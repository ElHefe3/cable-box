# An extra photo of the item behind a job, for the agent.
class JobPhotosController < ApplicationController
  before_action :require_agent!

  def show
    blob = Job.find(params[:id]).item.extra_photos.find(params[:photo_id]).image
    send_data blob.download, type: blob.content_type, disposition: "inline"
  end
end
