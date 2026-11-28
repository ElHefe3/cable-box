# An extra photo of an item (the first photo lives on the item itself). Uploaded once per key.
class ItemPhoto < ApplicationRecord
  belongs_to :item
  has_one_attached :image
  validates :idempotency_key, :sha256, presence: true

  def as_api = { id: id, sha256: sha256 }
end
