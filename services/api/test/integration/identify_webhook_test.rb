require "test_helper"
require "socket"

class IdentifyWebhookTest < ActionDispatch::IntegrationTest
  include ActiveJob::TestHelper
  JSON_HEADERS = { "Content-Type" => "application/json" }.freeze

  setup do
    @old = ENV.values_at("IDENTIFY_WEBHOOK_URL", "IDENTIFY_WEBHOOK_SECRET")
    Setting.delete_all
  end
  teardown { ENV["IDENTIFY_WEBHOOK_URL"], ENV["IDENTIFY_WEBHOOK_SECRET"] = @old }

  def configure(url = "http://127.0.0.1:9/hook") = ENV.update("IDENTIFY_WEBHOOK_URL" => url, "IDENTIFY_WEBHOOK_SECRET" => "s3cret")
  def item_id = response.parsed_body["id"]

  test "without configuration the server says so and sends nothing" do
    upload
    post "/items/#{item_id}/identify", headers: device
    assert_response :conflict
    assert_equal "webhook_not_configured", response.parsed_body.dig("error", "code")
    assert_no_enqueued_jobs only: IdentifyWebhookJob
  end

  test "capabilities report whether the webhook exists and whether it is automatic" do
    get "/capabilities", headers: device
    assert_equal({ "configured" => false, "auto" => false }, response.parsed_body["identify_webhook"])
    configure
    patch "/settings", params: { auto_identify: true }.to_json, headers: device.merge(JSON_HEADERS)
    get "/capabilities", headers: agent
    assert_equal({ "configured" => true, "auto" => true }, response.parsed_body["identify_webhook"])
  end

  test "Identify now queues one webhook and a second tap inside the gap is coalesced" do
    configure
    upload
    id = item_id
    assert_enqueued_jobs 1, only: IdentifyWebhookJob do
      post "/items/#{id}/identify", headers: device
      assert_response :accepted
      assert_equal false, response.parsed_body["throttled"]
    end
    assert_no_enqueued_jobs only: IdentifyWebhookJob do
      post "/items/#{id}/identify", headers: device
      assert_response :accepted
      assert_equal true, response.parsed_body["throttled"]
    end
  end

  test "only the phone can ask, and only for an item still in the queue" do
    configure
    upload
    id = item_id
    post "/items/#{id}/identify", headers: agent
    assert_response :forbidden
    Job.find_by!(item_id: id).update!(status: "claimed")
    post "/items/#{id}/identify", headers: device
    assert_response :conflict
    assert_equal "not_queued", response.parsed_body.dig("error", "code")
  end

  test "automatic identification fires on upload only when switched on" do
    configure
    assert_no_enqueued_jobs(only: IdentifyWebhookJob) { upload }
    patch "/settings", params: { auto_identify: true }.to_json, headers: device.merge(JSON_HEADERS)
    assert_response :success
    Setting.delete_by(key: IdentifyWebhook::THROTTLE_KEY)
    assert_enqueued_jobs(1, only: IdentifyWebhookJob) { upload }
    patch "/settings", params: { auto_identify: false }.to_json, headers: device.merge(JSON_HEADERS)
    Setting.delete_by(key: IdentifyWebhook::THROTTLE_KEY)
    assert_no_enqueued_jobs(only: IdentifyWebhookJob) { upload }
  end

  test "settings reject a bad value, the agent token, and automatic mode with no webhook" do
    patch "/settings", params: { auto_identify: "yes" }.to_json, headers: device.merge(JSON_HEADERS)
    assert_response :unprocessable_entity
    patch "/settings", params: { auto_identify: true }.to_json, headers: device.merge(JSON_HEADERS)
    assert_response :conflict
    configure
    patch "/settings", params: { auto_identify: true }.to_json, headers: agent.merge(JSON_HEADERS)
    assert_response :forbidden
  end

  test "an unusable URL or a missing secret counts as not configured" do
    ENV.update("IDENTIFY_WEBHOOK_URL" => "ftp://example.test/x", "IDENTIFY_WEBHOOK_SECRET" => "s")
    assert_not IdentifyWebhook.configured?
    ENV.update("IDENTIFY_WEBHOOK_URL" => "http://example.test/x", "IDENTIFY_WEBHOOK_SECRET" => "")
    assert_not IdentifyWebhook.configured?
    ENV["IDENTIFY_WEBHOOK_URL"] = "not a url"
    assert_not IdentifyWebhook.configured?
  end

  test "the request is signed, carries only ids and counts, and a failing receiver raises so the job retries" do
    upload
    seen = nil
    server = TCPServer.new("127.0.0.1", 0)
    port = server.addr[1]
    thread = Thread.new do
      2.times do |n|
        client = server.accept
        headers = {}
        line = client.gets
        while (l = client.gets) && l != "\r\n"
          k, v = l.chomp.split(": ", 2); headers[k.downcase] = v
        end
        body = client.read(headers["content-length"].to_i)
        seen = { line: line, headers: headers, body: body } if n.zero?
        client.write "HTTP/1.1 #{n.zero? ? 200 : 500} X\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
        client.close
      end
    end
    configure("http://127.0.0.1:#{port}/hook")
    assert_equal 200, IdentifyWebhook.deliver
    assert_match %r{\APOST /hook}, seen[:line]
    ts = seen[:headers]["x-cables-timestamp"]
    assert_equal IdentifyWebhook.signature(ts, seen[:body]), seen[:headers]["x-cables-signature"]
    body = JSON.parse(seen[:body])
    assert_equal %w[event job_ids queued sent_at], body.keys.sort
    assert_equal 1, body["queued"]
    assert_equal [ Job.first.id ], body["job_ids"]
    assert_raises(RuntimeError) { IdentifyWebhook.deliver }
    thread.join(2)
  ensure
    server&.close
  end

  test "the job sends nothing when no job is waiting any more" do
    configure
    upload
    Job.update_all(status: "claimed")
    sent = false
    IdentifyWebhook.singleton_class.alias_method :real_deliver, :deliver
    IdentifyWebhook.define_singleton_method(:deliver) { |**| sent = true }
    begin
      IdentifyWebhookJob.perform_now
    ensure
      IdentifyWebhook.singleton_class.alias_method :deliver, :real_deliver
    end
    assert_not sent
  end
end
