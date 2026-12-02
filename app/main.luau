--[[
Calculator: a house-style keypad page (public/index.html) over one stateless operation, `calculate`
(designs/002-agent-calculation.md). The keypad's `=` uses the same operation, so the keypad and an agent always show
the same answer (decision 001). Nothing is stored: the keypad session lives in each page, and agents cannot read it.
]]

local http = require("neocloud:http")

-- Show up on the NeoCloud desktop (flying-dice/neocloud-apps owns the shared `registry` namespace, bound as APPS).
do
	local ok, problem = pcall(function()
		require("neocloud:kv").bind("APPS"):put("calculator", {
			title = "Calculator",
			url = "/apps/calculator/",
			icon = "plus_slash_minus", -- a Framework7 Icons name
			color = "#b85000",
			description = "Everyday arithmetic on a keypad, and a calculate operation for agents.",
		})
	end)
	if not ok then
		print("not on the desktop: " .. tostring(problem))
	end
end

local MAX_LENGTH = 1000
local MAX_DEPTH = 64

--- The keypad's format: 12 significant digits, no trailing zeros, exponent without padding (1e-5, 1e14).
local function format(v: number): string
	if v == 0 then
		return "0"
	end
	local s = string.format("%.12g", v)
	local mantissa, sign, digits = s:match("^(.-)e([%+%-])0*(%d+)$")
	if mantissa then
		return mantissa .. "e" .. (sign == "-" and "-" or "") .. digits
	end
	return s
end

-- A raised failure: { code, message, data? }. Code 2's data is a sentence for the agent or the person.
local function invalid(sentence: string)
	error({ code = 2, message = "Invalid expression", data = sentence }, 0)
end

local SYMBOLS = { ["×"] = "*", ["÷"] = "/", ["−"] = "-" }

--- Split the text into tokens: numbers, operators and parentheses. Whitespace is ignored.
local function tokenize(text: string)
	local tokens = {}
	local i = 1
	while i <= #text do
		local c = text:sub(i, i)
		local matched = false
		for symbol, ascii in SYMBOLS do
			if text:sub(i, i + #symbol - 1) == symbol then
				table.insert(tokens, { kind = "op", value = ascii })
				i += #symbol
				matched = true
				break
			end
		end
		if not matched then
			if c:match("%s") then
				i += 1
			elseif c:match("[%d%.]") then
				local number = text:match("^%d*%.?%d*", i)
				local exponent = text:match("^[eE][%+%-]?%d+", i + #number)
				if exponent then
					number ..= exponent
				end
				local value = tonumber(number)
				if not value then
					invalid(`“{number}” is not a number`)
				end
				table.insert(tokens, { kind = "num", value = value })
				i += #number
			elseif c:match("[%+%-%*/%^%%%(%)]") then
				table.insert(tokens, { kind = "op", value = c })
				i += 1
			else
				local character = text:match("^[%z\1-\127\194-\244][\128-\191]*", i) or c
				invalid(`The expression contains “{character}”, which is not a number or an operator`)
			end
		end
	end
	if #tokens == 0 then
		invalid("The expression is empty")
	end
	return tokens
end

--- Recursive descent. Precedence: + − < × ÷ % < unary − < ^ (right-associative), so -2^2 is -4.
local function evaluate(text: string): number
	local tokens = tokenize(text)
	local pos = 1
	local depth = 0

	local function peek()
		return tokens[pos]
	end
	local function isOp(value)
		local t = tokens[pos]
		return t ~= nil and t.kind == "op" and t.value == value
	end

	local sum

	local function primary(): number
		local t = peek()
		if not t then
			invalid("The expression is incomplete")
		end
		if t.kind == "num" then
			pos += 1
			return t.value
		end
		if t.value == "(" then
			depth += 1
			if depth > MAX_DEPTH then
				invalid(`Parentheses are nested deeper than {MAX_DEPTH} levels`)
			end
			pos += 1
			local v = sum()
			if not isOp(")") then
				invalid("A parenthesis is not closed")
			end
			pos += 1
			depth -= 1
			return v
		end
		if t.value == ")" then
			invalid("A closing parenthesis has nothing before it")
		end
		invalid(`“{t.value}” needs a number before it`)
		return 0
	end

	local unary
	local function power(): number
		local base = primary()
		if isOp("^") then
			pos += 1
			local exponent = unary() -- right-associative; 2^-1 is allowed
			return base ^ exponent
		end
		return base
	end

	function unary(): number
		if isOp("-") or isOp("+") then
			local negative = isOp("-")
			pos += 1
			depth += 1
			if depth > MAX_DEPTH then
				invalid(`Signs are nested deeper than {MAX_DEPTH} levels`)
			end
			local v = unary()
			depth -= 1
			return negative and -v or v
		end
		return power()
	end

	local function product(): number
		local v = unary()
		while isOp("*") or isOp("/") or isOp("%") do
			local op = peek().value
			pos += 1
			local rhs = unary()
			if (op == "/" or op == "%") and rhs == 0 then
				error({ code = 1, message = "Can’t divide by zero" }, 0)
			end
			if op == "*" then
				v *= rhs
			elseif op == "/" then
				v /= rhs
			else
				v = math.fmod(v, rhs) -- the sign of the left operand: -7 % 3 is -1
			end
		end
		return v
	end

	function sum(): number
		local v = product()
		while isOp("+") or isOp("-") do
			local op = peek().value
			pos += 1
			local rhs = product()
			v = op == "+" and v + rhs or v - rhs
		end
		return v
	end

	local v = sum()
	if pos <= #tokens then
		local t = tokens[pos]
		if t.kind == "op" and t.value == ")" then
			invalid("A closing parenthesis has no opening one")
		end
		invalid("Two numbers or terms are next to each other without an operator")
	end
	if v ~= v or v == math.huge or v == -math.huge then
		error({ code = 3, message = "The result is too large" }, 0)
	end
	return v
end

local function fail(status: number, problem)
	return http.response(status, { error = problem.message, code = problem.code, data = problem.data })
end

--- calculate(expression) → { expression, result, display } or an error { error, code, data? }.
local function calculate(req)
	local ok, body = pcall(req.json, req)
	if not ok or type(body) ~= "userdata" then
		return fail(400, { code = 2, message = "Invalid expression", data = "Send { \"expression\": \"…\" } as JSON" })
	end
	local expression = body:get("expression")
	if type(expression) ~= "string" or #expression == 0 then
		return fail(400, { code = 2, message = "Invalid expression", data = "Give an expression of at least one character" })
	end
	if #expression > MAX_LENGTH then
		return fail(400, { code = 2, message = "Invalid expression", data = `The expression is longer than {MAX_LENGTH} characters` })
	end
	local done, outcome = pcall(evaluate, expression)
	if not done then
		if type(outcome) == "table" then
			return fail(422, outcome)
		end
		error(outcome, 0) -- a bug, not the expression: let the platform log it
	end
	return { expression = expression, result = outcome, display = format(outcome) }
end

local routes = {
	["POST /api/calculate"] = calculate,
	["GET /api"] = function()
		-- the agent surface, in prose (design 002): one read-only operation
		return {
			operations = {
				{
					name = "calculate",
					method = "POST",
					path = "api/calculate",
					body = { expression = "2 + 3 * 4" },
					returns = "{ expression, result, display }",
					errors = { "1 Can’t divide by zero", "2 Invalid expression (data explains)", "3 The result is too large" },
				},
			},
		}
	end,
}

http.on_request(function(req)
	local handler = routes[req.method .. " " .. req.path]
	if handler then
		return handler(req)
	end
	return http.response(404, { error = "Not found." })
end)
