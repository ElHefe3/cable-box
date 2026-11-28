# A paired phone. The token is shown once at pairing; only its digest is stored.
class Device < ApplicationRecord
  validates :name, :token_digest, presence: true

  def self.digest(token) = Digest::SHA256.hexdigest(token)

  # Returns [device, plaintext_token].
  def self.pair!(name)
    token = SecureRandom.urlsafe_base64(32)
    [ create!(name: name.to_s.strip.first(80).presence || "Phone", token_digest: digest(token)), token ]
  end

  # The active device for a bearer token, or nil.
  def self.authenticate(token)
    device = find_by(token_digest: digest(token), revoked_at: nil)
    device&.update_column(:last_seen_at, Time.current) if device && (device.last_seen_at.nil? || device.last_seen_at < 1.minute.ago)
    device
  end

  def revoke! = update!(revoked_at: Time.current)
end
