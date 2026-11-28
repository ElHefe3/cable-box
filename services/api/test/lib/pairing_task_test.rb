require "test_helper"
require "rake"

class PairingTaskTest < ActiveSupport::TestCase
  setup do
    Rails.application.load_tasks unless Rake::Task.task_defined?("pairing:create")
    Rake::Task["pairing:create"].reenable
  end

  def run_task(public_url: nil)
    old = ENV["CABLES_PUBLIC_URL"]
    public_url ? ENV["CABLES_PUBLIC_URL"] = public_url : ENV.delete("CABLES_PUBLIC_URL")
    out, = capture_io { Rake::Task["pairing:create"].invoke }
    out
  ensure
    old ? ENV["CABLES_PUBLIC_URL"] = old : ENV.delete("CABLES_PUBLIC_URL")
  end

  test "prints a one-time code and a scannable QR whose payload carries the server address" do
    out = run_task(public_url: "https://cables.example.invalid")
    code = out[/Pairing code: ([0-9A-Z]{10})/, 1]
    assert code, out
    assert_includes out, "cables-pair://#{code}?server=https%3A%2F%2Fcables.example.invalid"
    assert_includes out, "█", "an ANSI QR block is expected"
    assert PairingCode.redeem(code), "the printed code is valid and works once"
  end

  test "without a public address it still prints the code and says how to add the address" do
    out = run_task
    assert_match(/Pairing code: [0-9A-Z]{10}/, out)
    assert_match(/CABLES_PUBLIC_URL/, out)
    refute_includes out, "█"
  end
end
