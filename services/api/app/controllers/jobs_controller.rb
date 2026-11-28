class JobsController < ApplicationController
  before_action :require_agent!, only: %i[claim photo result release fail]

  def show = render(json: Job.find(params[:id]).as_api)

  def claim
    job = Job.claim_next
    job ? render(json: job.as_api) : head(:no_content)
  end

  def photo
    blob = Job.find(params[:id]).item.photo
    send_data blob.download, type: blob.content_type, disposition: "inline"
  end

  def release
    job = Job.find(params[:id])
    return render_error(:conflict, "not_claimed", "Job is not claimed") unless job.status == "claimed"

    job.update!(status: "queued", claimed_at: nil)
    render json: job.as_api
  end

  def fail
    job = Job.find(params[:id])
    return render_error(:conflict, "not_claimed", "Job is not claimed") unless job.status == "claimed"

    job.fail!(params[:reason])
    render json: job.as_api
  end

  def result
    job = Job.find(params[:id])
    return render_error(:conflict, "not_claimed", "Job is not claimed") unless job.status == "claimed"

    errors = job.submit(JSON.parse(request.body.read))
    errors.empty? ? render(json: job.as_api) : render_error(:unprocessable_entity, "invalid_result", errors.first(5).join("; "))
  rescue JSON::ParserError
    render_error :bad_request, "bad_json", "Body is not JSON"
  end
end
