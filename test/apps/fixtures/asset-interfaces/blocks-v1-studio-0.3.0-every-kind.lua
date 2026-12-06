--[=[ basyx-studio-blocks/1 hash=9c4ea0aa
{"version":1,"outputs":[{"sinkId":"clamp_both","start":{"kind":"source","id":"x"},"steps":[{"op":"clamp","min":0,"max":100}]},{"sinkId":"clamp_max","start":{"kind":"source","id":"x"},"steps":[{"op":"abs"},{"op":"clamp","max":50}]},{"sinkId":"clamp_min","start":{"kind":"source","id":"y"},"steps":[{"op":"clamp","min":5}]},{"sinkId":"not","start":{"kind":"source","id":"z"},"steps":[{"op":"not"}]},{"sinkId":"to_number","start":{"kind":"source","id":"n"},"steps":[{"op":"convert","to":"number"},{"op":"arithmetic","operator":"+","operand":{"kind":"number","value":1}}]},{"sinkId":"to_string","start":{"kind":"source","id":"x"},"steps":[{"op":"convert","to":"string"}]},{"sinkId":"to_boolean","start":{"kind":"source","id":"b"},"steps":[{"op":"convert","to":"boolean"}]},{"sinkId":"sum","start":{"kind":"aggregate","fn":"sum","ids":["x","y"]},"steps":[]},{"sinkId":"min","start":{"kind":"aggregate","fn":"min","ids":["x","y"]},"steps":[]},{"sinkId":"max","start":{"kind":"aggregate","fn":"max","ids":["x","y"]},"steps":[]},{"sinkId":"all","start":{"kind":"aggregate","fn":"all","ids":["z","t"]},"steps":[]},{"sinkId":"any","start":{"kind":"aggregate","fn":"any","ids":["z","t"]},"steps":[]},{"sinkId":"count","start":{"kind":"aggregate","fn":"countTrue","ids":["z","t"]},"steps":[]},{"sinkId":"const_number","start":{"kind":"constant","value":3.5},"steps":[{"op":"arithmetic","operator":"-","operand":{"kind":"number","value":1}}]},{"sinkId":"const_bool","start":{"kind":"constant","value":true},"steps":[]},{"sinkId":"divide","start":{"kind":"source","id":"x"},"steps":[{"op":"arithmetic","operator":"-","operand":{"kind":"number","value":3}},{"op":"arithmetic","operator":"/","operand":{"kind":"source","id":"y"}}]},{"sinkId":"compare_source","start":{"kind":"source","id":"x"},"steps":[{"op":"compare","operator":"<=","operand":{"kind":"source","id":"y"}},{"op":"not"}]},{"sinkId":"compare_eq","start":{"kind":"source","id":"x"},"steps":[{"op":"round","digits":0},{"op":"compare","operator":"~=","operand":{"kind":"number","value":2000}}]},{"sinkId":"map_no_fallback","start":{"kind":"source","id":"s"},"steps":[{"op":"map","entries":[{"from":"on","to":"1"},{"from":"off","to":"0"}]}]},{"sinkId":"round_unit","start":{"kind":"source","id":"x"},"steps":[{"op":"unit","from":"K","to":"Cel"},{"op":"round","digits":2}]}]}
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
  -- clamp_both
  if sources["x"] ~= nil then
    local value = sources["x"]
    if num(value) < 0 then value = 0 end
    if num(value) > 100 then value = 100 end
    result["clamp_both"] = value
  end
  -- clamp_max
  if sources["x"] ~= nil then
    local value = sources["x"]
    value = math.abs(num(value))
    if num(value) > 50 then value = 50 end
    result["clamp_max"] = value
  end
  -- clamp_min
  if sources["y"] ~= nil then
    local value = sources["y"]
    if num(value) < 5 then value = 5 end
    result["clamp_min"] = value
  end
  -- not
  if sources["z"] ~= nil then
    local value = sources["z"]
    value = not value
    result["not"] = value
  end
  -- to_number
  if sources["n"] ~= nil then
    local value = sources["n"]
    value = tonumber(value)
    value = num(value) + num(1)
    result["to_number"] = value
  end
  -- to_string
  if sources["x"] ~= nil then
    local value = sources["x"]
    value = text(value)
    result["to_string"] = value
  end
  -- to_boolean
  if sources["b"] ~= nil then
    local value = sources["b"]
    value = value == true or value == "true" or (type(value) == "number" and value ~= 0)
    result["to_boolean"] = value
  end
  -- sum
  if sources["x"] ~= nil and sources["y"] ~= nil then
    local value = num(sources["x"]) + num(sources["y"])
    result["sum"] = value
  end
  -- min
  if sources["x"] ~= nil and sources["y"] ~= nil then
    local value = math.min(num(sources["x"]), num(sources["y"]))
    result["min"] = value
  end
  -- max
  if sources["x"] ~= nil and sources["y"] ~= nil then
    local value = math.max(num(sources["x"]), num(sources["y"]))
    result["max"] = value
  end
  -- all
  if sources["z"] ~= nil and sources["t"] ~= nil then
    local value = sources["z"] == true and sources["t"] == true
    result["all"] = value
  end
  -- any
  if sources["z"] ~= nil and sources["t"] ~= nil then
    local value = sources["z"] == true or sources["t"] == true
    result["any"] = value
  end
  -- count
  if sources["z"] ~= nil and sources["t"] ~= nil then
    local value = (sources["z"] == true and 1 or 0) + (sources["t"] == true and 1 or 0)
    result["count"] = value
  end
  -- const_number
  if true then
    local value = 3.5
    value = num(value) - num(1)
    result["const_number"] = value
  end
  -- const_bool
  if true then
    local value = true
    result["const_bool"] = value
  end
  -- divide
  if sources["x"] ~= nil and sources["y"] ~= nil then
    local value = sources["x"]
    value = num(value) - num(3)
    value = num(value) / num(sources["y"])
    result["divide"] = value
  end
  -- compare_source
  if sources["x"] ~= nil and sources["y"] ~= nil then
    local value = sources["x"]
    value = num(value) <= num(sources["y"])
    value = not value
    result["compare_source"] = value
  end
  -- compare_eq
  if sources["x"] ~= nil then
    local value = sources["x"]
    value = math.floor(num(value) * 1 + 0.5) / 1
    value = value ~= 2000
    result["compare_eq"] = value
  end
  -- map_no_fallback
  if sources["s"] ~= nil then
    local value = sources["s"]
    local key = text(value)
    if key == "on" then value = "1"
    elseif key == "off" then value = "0"
    end
    result["map_no_fallback"] = value
  end
  -- round_unit
  if sources["x"] ~= nil then
    local value = sources["x"]
    value = num(value) + (-273.15) -- K to Cel
    value = math.floor(num(value) * 100 + 0.5) / 100
    result["round_unit"] = value
  end
  return result
end
