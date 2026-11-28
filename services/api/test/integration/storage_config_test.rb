require "test_helper"

# The photo store is chosen by configuration only (ADR 0002): disk in dev and tests, an
# S3-compatible bucket in production through STORAGE_SERVICE and the S3_* variables.
class StorageConfigTest < ActiveSupport::TestCase
  S3_ENV = { "S3_ENDPOINT" => "https://store.example.invalid", "S3_BUCKET" => "photos", "S3_REGION" => "garage",
             "S3_ACCESS_KEY_ID" => "id", "S3_SECRET_ACCESS_KEY" => "secret" }.freeze

  def storage_config
    YAML.safe_load(ERB.new(Rails.root.join("config/storage.yml").read).result, aliases: true).deep_symbolize_keys
  end

  test "tests run on the disk service" do
    assert_equal :test, Rails.application.config.active_storage.service
    assert_equal "ActiveStorage::Service::DiskService", ActiveStorage::Blob.service.class.name
  end

  test "the s3 service is built from the environment with no code change" do
    old = S3_ENV.to_h { |key, _| [ key, ENV[key] ] }
    S3_ENV.each { |key, value| ENV[key] = value }
    service = ActiveStorage::Service.configure(:s3, storage_config)
    assert_equal "ActiveStorage::Service::S3Service", service.class.name
    assert_equal "photos", service.bucket.name
  ensure
    old.each { |key, value| value.nil? ? ENV.delete(key) : ENV[key] = value }
  end

  test "production picks the store from STORAGE_SERVICE" do
    source = Rails.root.join("config/environments/production.rb").read
    assert_match(/active_storage\.service = ENV\.fetch\("STORAGE_SERVICE", "local"\)\.to_sym/, source)
  end
end
