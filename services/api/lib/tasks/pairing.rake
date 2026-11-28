require "cgi"

# Run on the server: bin/rails pairing:create, devices:list, devices:revoke[ID]
module PairingQr
  # Draws the QR with full blocks: light modules are blocks, so it reads correctly on a dark
  # terminal (set QR_LIGHT_TERMINAL=1 for a light one). Includes the 4-module quiet zone.
  def self.render(text)
    modules = RQRCode::QRCode.new(text, level: :m).modules
    size = modules.size + 8
    light_terminal = ENV["QR_LIGHT_TERMINAL"] == "1"
    blocks = lambda do |dark|
      block = light_terminal ? dark : !dark
      block ? "██" : "  "
    end
    rows = Array.new(size) do |y|
      Array.new(size) do |x|
        inside = x >= 4 && x < size - 4 && y >= 4 && y < size - 4
        blocks.call(inside && modules[y - 4][x - 4])
      end.join
    end
    rows.join("\n")
  end
end

namespace :pairing do
  desc "Create a one-time pairing code (valid 15 minutes) and print it with a QR the phone can scan"
  task create: :environment do
    code = PairingCode.issue
    server = ENV["CABLES_PUBLIC_URL"].to_s.strip.chomp("/")
    puts "Pairing code: #{code}"
    if server.empty?
      puts "Set CABLES_PUBLIC_URL (the HTTPS address the phone uses) to also get a QR code."
    else
      payload = "cables-pair://#{code}?server=#{CGI.escape(server)}"
      puts "QR payload:   #{payload}"
      puts
      puts PairingQr.render(payload)
    end
    puts
    puts "Valid for 15 minutes, works once."
  end
end

namespace :devices do
  desc "List paired devices"
  task list: :environment do
    Device.order(:created_at).each do |d|
      puts [ d.id, d.name, d.revoked_at ? "REVOKED" : "active", d.last_seen_at&.iso8601 || "never seen" ].join("  ")
    end
  end

  desc "Revoke a device: bin/rails devices:revoke[ID]"
  task :revoke, [ :id ] => :environment do |_t, args|
    Device.find(args[:id]).revoke!
    puts "Revoked."
  end
end
