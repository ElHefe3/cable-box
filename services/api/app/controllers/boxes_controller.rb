class BoxesController < ApplicationController
  # The agent token can look at boxes (the MCP viewing tools); changing them is the phone's job.
  before_action :require_device!, except: %i[index show]

  def index
    boxes = Box.includes(:items).order(:created_at)
    boxes = boxes.where(code: Box.normalise_code(params[:code])) if params[:code].present?
    if params[:q].present?
      like = "%#{Box.sanitize_sql_like(params[:q].to_s.strip.first(100))}%"
      boxes = boxes.where("boxes.label ILIKE :q OR boxes.description ILIKE :q OR boxes.code ILIKE :q", q: like)
    end
    render json: { boxes: boxes.map(&:as_api) }
  end

  def show = render(json: Box.find(params[:id]).as_api)

  def create
    box = Box.new(box_params)
    box.save ? render(json: box.as_api, status: :created) : invalid(box)
  end

  def update
    box = Box.find(params[:id])
    box.update(box_params) ? render(json: box.as_api) : invalid(box)
  end

  # The box goes; its items stay and are no longer in a box (the foreign key nullifies them).
  def destroy
    Box.find(params[:id]).destroy!
    head :no_content
  end

  private

  def box_params = params.permit(:label, :description)

  def invalid(record)
    render_error :unprocessable_entity, "invalid", record.errors.full_messages.to_sentence
  end
end
