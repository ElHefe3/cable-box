# Small server-side switches the owner changes from the phone. One row per key.
class Setting < ApplicationRecord
  self.primary_key = "key"

  def self.get(key, default = nil)
    row = find_by(key: key)
    row ? row.value : default
  end

  def self.put(key, value)
    row = find_or_initialize_by(key: key)
    row.update!(value: value)
    value
  end

  def self.auto_identify? = get("auto_identify", false) == true
end
