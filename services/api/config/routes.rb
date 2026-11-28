Rails.application.routes.draw do
  get "up" => "rails/health#show", as: :rails_health_check
  get "health" => "health#show"

  post "pairing/redeem" => "pairing#redeem"
  post "uploads" => "uploads#create"
  resources :items, only: %i[index show] do
    get :photo, on: :member
  end
  post "jobs/claim" => "jobs#claim"
  resources :jobs, only: :show do
    get :photo, on: :member
    post :result, on: :member
    post :release, on: :member
  end
end
