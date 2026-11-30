# One identification job per photo. Agents claim queued jobs; two agents never get the same one.
class Job < ApplicationRecord
  belongs_to :item
  STATUSES = %w[queued claimed identified needs_human failed].freeze
  validates :status, inclusion: { in: STATUSES }

  RESULT_SCHEMA = JSONSchemer.schema(Cables::CONTRACTS_DIR.join("schemas/identification-result.schema.json"))

  STALE_AFTER = 15.minutes   # a claim older than this is assumed abandoned
  MAX_ATTEMPTS = 3
  MAX_PROMPT = 500           # the owner's optional hint when asking the agent to look again
  validates :prompt, length: { maximum: MAX_PROMPT }

  # Atomically take the oldest queued job, or nil. Abandoned claims are recovered first: they go
  # back to the queue, or fail for good after MAX_ATTEMPTS so one bad photo cannot loop forever.
  def self.claim_next
    transaction do
      release_stale!
      job = where(status: "queued").order(:created_at).lock("FOR UPDATE SKIP LOCKED").first
      job&.update!(status: "claimed", claimed_at: Time.current, attempts: job.attempts + 1)
      job
    end
  end

  def self.release_stale!
    where(status: "claimed").where("claimed_at < ?", STALE_AFTER.ago).find_each do |job|
      if job.attempts >= MAX_ATTEMPTS
        job.fail!("Gave up after #{MAX_ATTEMPTS} attempts without a result")
      else
        job.update!(status: "queued", claimed_at: nil)
      end
    end
  end

  def fail!(reason)
    update!(status: "failed", error: reason.to_s.strip.first(300).presence || "Identification failed")
    item.update!(status: "identification_failed")
  end

  # Owner action: put a failed job back in the queue with a fresh set of attempts.
  def retry!
    update!(status: "queued", attempts: 0, error: nil, claimed_at: nil)
    item.update!(status: "draft")
  end

  # Owner action: ask again, optionally with a hint for the agent. Only a finished job can be resubmitted.
  # The previous result stays until a new one replaces it, so a failed second attempt loses nothing.
  def resubmit!(prompt)
    update!(status: "queued", attempts: 0, error: nil, claimed_at: nil, prompt: prompt.to_s.strip.presence)
    item.update!(status: "draft")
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

  def as_api = { id: id, item_id: item_id, status: status, error: error, prompt: prompt, attempts: attempts, extra_photo_ids: item.extra_photos.map(&:id), claimed_at: claimed_at, created_at: created_at }
end
