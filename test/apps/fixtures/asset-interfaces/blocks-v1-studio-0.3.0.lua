--[=[ basyx-studio-blocks/1 hash=44429021
{"version":1,"outputs":[{"sinkId":"a","start":{"kind":"source","id":"x"},"steps":[{"op":"unit","from":"W","to":"kW"},{"op":"arithmetic","operator":"*","operand":{"kind":"source","id":"y"}}]},{"sinkId":"b","start":{"kind":"aggregate","fn":"mean","ids":["x","y"]},"steps":[{"op":"compare","operator":">","operand":{"kind":"number","value":10}},{"op":"map","entries":[{"from":"true","to":"high"}],"fallback":"low"}]},{"sinkId":"c","start":{"kind":"constant","value":"on"},"steps":[]},{"sinkId":"d","start":{"kind":"source","id":"x"},"steps":[{"op":"unit","from":"FAH","to":"Cel"},{"op":"round","digits":1},{"op":"linear","factor":0.1,"offset":-5}]}]}
]=]
-- Generated from blocks by BaSyx Studio. Changing the code here leaves the blocks.
local function num(value)
  local number = tonumber(value)
  if number == nil then error("not a number: " .. tostring(value), 2) end
  return number
end
local function text(value)
  if type(value) == "number" and value == math.floor(value) and value > -1e15 and value < 1e15 then
    return string.format("%d", value)
  end
  return tostring(value)
end
function aimc_main(sources)
  local result = {}
  -- a
  if sources["x"] ~= nil and sources["y"] ~= nil then
    local value = sources["x"]
    value = num(value) * 0.001 -- W to kW
    value = num(value) * num(sources["y"])
    result["a"] = value
  end
  -- b
  if sources["x"] ~= nil and sources["y"] ~= nil then
    local value = (num(sources["x"]) + num(sources["y"])) / 2
    value = num(value) > num(10)
    local key = text(value)
    if key == "true" then value = "high"
    else value = "low"
    end
    result["b"] = value
  end
  -- c
  if true then
    local value = "on"
    result["c"] = value
  end
  -- d
  if sources["x"] ~= nil then
    local value = sources["x"]
    value = num(value) * 0.555555555555556 + (-17.7777777777778) -- FAH to Cel
    value = math.floor(num(value) * 10 + 0.5) / 10
    value = num(value) * 0.1 + (-5)
    result["d"] = value
  end
  return result
end
