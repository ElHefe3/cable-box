# One thing the owner photographed. Unknown is a valid state for every field except id.
class Item < ApplicationRecord
  has_one_attached :photo
  has_one :job, dependent: :destroy

  DISPOSITIONS = %w[undecided keep recycle].freeze
  validates :disposition, inclusion: { in: DISPOSITIONS }
  validates :idempotency_key, :photo_sha256, presence: true

  def as_api
    { id: id, status: status, disposition: disposition, name: name, notes: notes, cable_type: cable_type,
      job_id: job&.id, result: job&.result, created_at: created_at, updated_at: updated_at }
  end
end
