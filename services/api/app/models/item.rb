# One thing the owner photographed or described. Unknown is a valid state for every field except id.
class Item < ApplicationRecord
  has_one_attached :photo
  belongs_to :box, optional: true
  has_one :job, dependent: :destroy
  has_many :extra_photos, -> { order(:created_at) }, class_name: "ItemPhoto", dependent: :destroy

  # What the owner decided. The agent only ever suggests keep, recycle or undecided.
  OWNER_STATUSES = %w[needs_review confirmed].freeze
  DISPOSITIONS = %w[undecided keep sell donate recycle discard].freeze
  validates :disposition, inclusion: { in: DISPOSITIONS }

  FIELDS_SCHEMA = JSONSchemer.schema(JSON.parse(Cables::CONTRACTS_DIR.join("schemas/identification-result.schema.json").read).dig("properties", "fields"))
  FIELD_KEYS = %w[key label type value unit].freeze

  # The owner's list of field edits. `source` comes back from the API on reads and is ignored here.
  validate :details_follow_the_contract

  def photo_count = (photo.attached? ? 1 : 0) + extra_photos.size

  # What the item is: the owner's word, else the agent's, else "cable" for results made before kind existed.
  def effective_kind
    kind.presence || job&.result&.dig("kind").presence || job&.result&.dig("cable", "type").presence
  end

  # The fields to show: the agent's, with the owner's edits applied by key, then the owner's additions.
  def effective_fields
    mine = Array(details).map { |field| field.slice(*FIELD_KEYS).merge("source" => "owner") }
    ai = ai_fields.map { |field| field.merge("source" => "ai") }
    mine_by_key = mine.index_by { _1["key"] }
    ai.map { |field| mine_by_key.delete(field["key"]) || field } + mine_by_key.values
  end

  # Results made before fields existed carry a `cable` object; show it as fields so old items still read well.
  def ai_fields
    result = job&.result or return []
    return Array(result["fields"]) if result.key?("fields")

    cable = result["cable"] or return []
    [
      [ "connectors", "Connectors", "list", cable["connectors"].presence ],
      [ "length", "Visible length", "number", cable["visible_length_cm"], "cm" ],
      [ "markings", "Markings", "text", cable["markings"] ],
      [ "standard", "Likely standard", "text", cable["likely_standard"] ],
      [ "condition", "Condition", "text", cable["condition_notes"] ]
    ].filter_map do |key, label, type, value, unit|
      { "key" => key, "label" => label, "type" => type, "value" => value, "unit" => unit }.compact if value.present? || value == 0
    end
  end

  def details_follow_the_contract
    errors.add(:base, "Fields are invalid: #{FIELDS_SCHEMA.validate(Array(details)).first["error"]}") unless FIELDS_SCHEMA.valid?(Array(details))
    keys = Array(details).map { _1["key"] }
    errors.add(:base, "Field keys must be unique") if keys.uniq.size != keys.size
  end

  def as_api
    { id: id, status: status, disposition: disposition, name: name, notes: notes, cable_type: cable_type, kind: effective_kind, fields: effective_fields, box_id: box_id,
      photo_count: photo_count, extra_photo_ids: extra_photos.map(&:id),
      job_id: job&.id, job_status: job&.status, job_error: job&.error, job_prompt: job&.prompt, result: job&.result,
      created_at: created_at, updated_at: updated_at }
  end
end
