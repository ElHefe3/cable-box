# A physical box. The code is assigned here, never by a client, and never changes (ADR 0004).
# A deleted box leaves its items in place, unboxed. Its code could in theory be drawn again later
# (one in 810,000), so a label printed for a deleted box should be thrown away.
class Box < ApplicationRecord
  ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ".chars.freeze

  has_many :items, dependent: :nullify
  before_validation :assign_code, on: :create

  validates :label, presence: true, length: { maximum: 80 }
  validates :description, length: { maximum: 500 }
  validates :code, format: { with: /\ABOX-[#{ALPHABET.join}]{4}\z/o }, uniqueness: true

  def self.random_suffix = Array.new(4) { ALPHABET[SecureRandom.random_number(ALPHABET.size)] }.join

  def self.normalise_code(raw)
    value = raw.to_s.strip.upcase
    value.start_with?("BOX-") ? value : "BOX-#{value}"
  end

  def as_api
    { id: id, code: code, label: label, description: description, item_ids: items.order(:created_at).pluck(:id),
      created_at: created_at, updated_at: updated_at }
  end

  private

  def assign_code
    return if code.present?

    10.times do
      candidate = "BOX-#{self.class.random_suffix}"
      return self.code = candidate unless self.class.exists?(code: candidate)
    end
    raise "could not assign a unique box code"
  end
end
