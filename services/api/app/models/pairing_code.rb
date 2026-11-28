# One-time code the owner creates on the server and enters or scans on the phone.
class PairingCode < ApplicationRecord
  ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ".chars.freeze
  LENGTH = 10

  def self.digest(code) = Digest::SHA256.hexdigest(code.to_s.strip.upcase.delete("-"))

  # Creates a code and returns the plaintext (never stored).
  def self.issue(ttl: 15.minutes)
    code = Array.new(LENGTH) { ALPHABET[SecureRandom.random_number(ALPHABET.size)] }.join
    create!(code_digest: digest(code), expires_at: Time.current + ttl)
    code
  end

  # Burns the code atomically; true if it was valid.
  def self.redeem(code)
    where(code_digest: digest(code), used_at: nil).where("expires_at > ?", Time.current)
      .update_all(used_at: Time.current) == 1
  end
end
