# Run on the server: bin/rails pairing:create, devices:list, devices:revoke[ID]
namespace :pairing do
  desc "Create a one-time pairing code (valid 15 minutes) and print the payload for the QR"
  task create: :environment do
    code = PairingCode.issue
    puts "Pairing code: #{code}"
    puts "QR payload:   cables-pair://#{code}"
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
