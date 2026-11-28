# One thing the owner photographed or described. Unknown is a valid state for every field except id.
class Item < ApplicationRecord
  has_one_attached :photo
  belongs_to :box, optional: true
  has_one :job, dependent: :destroy
  has_many :extra_photos, -> { order(:created_at) }, class_name: "ItemPhoto", dependent: :destroy

  DISPOSITIONS = %w[undecided keep recycle].freeze
  validates :disposition, inclusion: { in: DISPOSITIONS }

  def photo_count = (photo.attached? ? 1 : 0) + extra_photos.size

  def as_api
    { id: id, status: status, disposition: disposition, name: name, notes: notes, cable_type: cable_type, box_id: box_id,
      photo_count: photo_count, extra_photo_ids: extra_photos.map(&:id),
      job_id: job&.id, job_status: job&.status, job_error: job&.error, result: job&.result,
      created_at: created_at, updated_at: updated_at }
  end
end
