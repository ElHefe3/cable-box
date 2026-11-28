# One identification job per photo. Agents claim queued jobs; two agents never get the same one.
class Job < ApplicationRecord
  belongs_to :item
  STATUSES = %w[queued claimed identified needs_human failed].freeze
  validates :status, inclusion: { in: STATUSES }

  RESULT_SCHEMA = JSONSchemer.schema(Rails.root.join("../../contracts/schemas/identification-result.schema.json"))

  # Atomically take the oldest queued job, or nil.
  def self.claim_next
    transaction do
      job = where(status: "queued").order(:created_at).lock("FOR UPDATE SKIP LOCKED").first
      job&.update!(status: "claimed", claimed_at: Time.current)
      job
    end
  end

  # Returns error messages; empty when the result was accepted.
  def submit(result)
    errors = RESULT_SCHEMA.validate(result).map { _1["error"] }
    errors << "job_id does not match this job" if result.is_a?(Hash) && result["job_id"] != id
    return errors if errors.any?

    update!(status: result["status"], result: result)
    item.update!(status: "needs_review")
    []
  end

  def as_api = { id: id, item_id: item_id, status: status, claimed_at: claimed_at, created_at: created_at }
end
