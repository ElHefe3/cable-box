module Cables
  VERSION = ENV.fetch("CABLES_VERSION", "0.0.0-dev")

  # The shared contracts folder: next to the app in the repo, copied into the image under /rails/contracts.
  CONTRACTS_DIR = Pathname.new(ENV.fetch("CABLES_CONTRACTS_DIR") { Rails.root.join("../../contracts").to_s }).cleanpath
end
