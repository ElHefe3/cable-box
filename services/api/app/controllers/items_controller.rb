class ItemsController < ApplicationController
  before_action :require_device!, only: %i[create update destroy retry]

  # Text search is literal (no LIKE patterns) and covers the owner's fields and the agent's result.
  # Filters: q, box_id, disposition, status. Newest first, at most `limit` (default 200, max 500).
  def index
    limit = params.fetch(:limit, 200).to_i.clamp(1, 500)
    items = Item.includes(:job, :extra_photos).left_joins(:job).order(created_at: :desc).limit(limit)
    items = items.where(box_id: params[:box_id]) if params[:box_id].present?
    items = items.where(disposition: params[:disposition]) if params[:disposition].present?
    items = items.where(status: params[:status]) if params[:status].present?
    if params[:q].present?
      like = "%#{Item.sanitize_sql_like(params[:q].to_s.strip.first(100))}%"
      items = items.where(
        "items.name ILIKE :q OR items.notes ILIKE :q OR items.cable_type ILIKE :q OR jobs.result::text ILIKE :q", q: like
      )
    end
    render json: { items: items.map(&:as_api), limit: limit }
  end

  def show = render(json: Item.find(params[:id]).as_api)

  # An item made by hand, without a photo. It has no identification job.
  def create
    item = Item.new(params.permit(:name, :notes, :cable_type).to_h)
    if item.save
      render json: item.as_api, status: :created
    else
      render_error :unprocessable_entity, "invalid", item.errors.full_messages.to_sentence
    end
  end

  # Disposition and details are the owner's; they never touch the identification result.
  def update
    item = Item.find(params[:id])
    attrs = params.permit(:name, :notes, :cable_type, :disposition, :box_id).to_h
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
    render json: item.reload.as_api
  end

  def photo
    blob = Item.find(params[:id]).photo
    send_data blob.download, type: blob.content_type, disposition: "inline"
  end
end
