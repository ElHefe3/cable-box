class ItemsController < ApplicationController
  before_action :require_device!, only: %i[create update destroy retry resubmit identify]

  # Text search is literal (no LIKE patterns) and covers the owner's fields and the agent's result.
  # Filters (all combine): q, box_id (or "none"), disposition (or "decided"), status. Newest first, at most `limit` (default 200, max 500), starting after `offset`.
  def index
    limit = params.fetch(:limit, 200).to_i.clamp(1, 500)
    # offset lets the phone read past the first page: newest first, so offset 200 is the next 200.
    items = Item.includes(:job, :extra_photos).left_joins(:job).order(created_at: :desc, id: :desc).limit(limit).offset(params.fetch(:offset, 0).to_i.clamp(0, 100_000))
    # box_id=none means not in any box; disposition=decided means anything but undecided.
    items = items.where(box_id: params[:box_id] == "none" ? nil : params[:box_id]) if params[:box_id].present?
    if params[:disposition] == "decided"
      items = items.where.not(disposition: "undecided")
    elsif params[:disposition].present?
      items = items.where(disposition: params[:disposition])
    end
    items = items.where(status: params[:status]) if params[:status].present?
    if params[:q].present?
      like = "%#{Item.sanitize_sql_like(params[:q].to_s.strip.first(100))}%"
      items = items.where(
        "items.name ILIKE :q OR items.notes ILIKE :q OR items.cable_type ILIKE :q OR items.kind ILIKE :q OR items.details::text ILIKE :q OR jobs.result::text ILIKE :q", q: like
      )
    end
    render json: { items: items.map(&:as_api), limit: limit }
  end

  def show = render(json: Item.find(params[:id]).as_api)

  # An item made by hand, without a photo. It has no identification job.
  def create
    attrs = params.permit(:name, :notes, :cable_type, :kind).to_h
    attrs["details"] = owner_fields(params[:fields]) if params.key?(:fields)
    item = Item.new(attrs)
    if item.save
      render json: item.as_api, status: :created
    else
      render_error :unprocessable_entity, "invalid", item.errors.full_messages.to_sentence
    end
  end

  # Disposition and details are the owner's; they never touch the identification result.
  def update
    item = Item.find(params[:id])
    attrs = params.permit(:name, :notes, :cable_type, :kind, :disposition, :box_id, :status).to_h
    # The owner can mark a review done or reopen it, nothing else about the status is theirs to set.
    if attrs.key?("status") && !Item::OWNER_STATUSES.include?(attrs["status"])
      return render_error(:unprocessable_entity, "invalid", "Status can only be needs_review or confirmed")
    end
    attrs["details"] = owner_fields(params[:fields]) if params.key?(:fields)
    # Match on the id column explicitly: a bare exists?(value) lets the value's type decide the query.
    if attrs["box_id"].present? && !Box.exists?(id: attrs["box_id"].to_s)
      return render_error(:unprocessable_entity, "invalid", "Box does not exist")
    end

    if item.update(attrs)
      render json: item.as_api
    else
      render_error :unprocessable_entity, "invalid", item.errors.full_messages.to_sentence
    end
  end

  def destroy
    Item.find(params[:id]).destroy!
    head :no_content
  end

  def retry
    item = Item.find(params[:id])
    return render_error(:conflict, "not_failed", "Only a failed identification can be retried") unless item.job&.status == "failed"

    item.job.retry!
    IdentifyWebhook.request_if_automatic!
    render json: item.reload.as_api
  end

  # Owner action: ask the agent to look again, with an optional hint. Not while it is already waiting or being worked on.
  def resubmit
    item = Item.find(params[:id])
    job = item.job
    return render_error(:conflict, "no_job", "This item has no photo to identify") unless job
    return render_error(:conflict, "in_progress", "This item is already waiting to be identified") unless %w[identified needs_human failed].include?(job.status)

    prompt = params[:prompt].to_s.strip
    return render_error(:unprocessable_entity, "invalid", "The hint can be at most #{Job::MAX_PROMPT} characters") if prompt.length > Job::MAX_PROMPT

    job.resubmit!(prompt)
    IdentifyWebhook.request_if_automatic!
    render json: item.reload.as_api
  end

  # Owner action: tell the agent runner that work is waiting. The job stays queued; nothing is claimed here.
  def identify
    item = Item.find(params[:id])
    return render_error(:conflict, "not_queued", "Only an item waiting in the queue can be identified now") unless item.job&.status == "queued"

    case IdentifyWebhook.request!
    when :not_configured then render_error(:conflict, "webhook_not_configured", "This server has no identification webhook")
    when :throttled then render json: { requested: true, throttled: true }, status: :accepted
    else render json: { requested: true, throttled: false }, status: :accepted
    end
  end

  def photo
    blob = Item.find(params[:id]).photo
    send_data blob.download, type: blob.content_type, disposition: "inline"
  end

  private

  # The owner's field edits arrive as an array of hashes with mixed value types, so read the raw JSON.
  def owner_fields(raw)
    list = raw.respond_to?(:map) ? raw.map { |field| field.respond_to?(:to_unsafe_h) ? field.to_unsafe_h : field } : raw
    Array(list).map { |field| field.is_a?(Hash) ? field.slice(*Item::FIELD_KEYS) : field }
  end
end
