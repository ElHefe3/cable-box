#!/usr/bin/env ruby
# Builds contracts/generated/api.schema.json from contracts/openapi.yaml: one draft-07 JSON Schema
# with every component schema under "definitions", so the phone's Rust types can be generated from it.
# Usage: ruby contracts/tools/bundle.rb          (writes the file)
require "json"
require "yaml"
require "pathname"

module ContractBundle
  ROOT = Pathname.new(__dir__).join("..").expand_path
  # date-time and binary have no plain Rust type without extra crates; they stay strings.
  DROP_FORMATS = %w[date-time binary].freeze

  def self.build
    doc = YAML.safe_load_file(ROOT.join("openapi.yaml"))
    definitions = doc.dig("components", "schemas").transform_values { |schema| convert(schema) }
    {
      "$schema" => "http://json-schema.org/draft-07/schema#",
      "title" => "Cable box API types",
      "description" => "Generated from contracts/openapi.yaml by contracts/tools/bundle.rb. Do not edit.",
      "definitions" => definitions
    }
  end

  # Rewrites OpenAPI refs and inlines the external identification result schema.
  def self.convert(node)
    case node
    when Hash
      if (ref = node["$ref"])
        return external(ref) unless ref.start_with?("#/")

        return { "$ref" => ref.sub("#/components/schemas/", "#/definitions/") }
      end
      node.each_with_object({}) do |(key, value), out|
        next if key == "format" && DROP_FORMATS.include?(value)

        out[key] = convert(value)
      end
    when Array then node.map { convert(_1) }
    else node
    end
  end

  def self.external(path)
    schema = JSON.parse(ROOT.join(path).read)
    schema.delete("$schema")
    schema.delete("$id")
    convert(schema)
  end

  def self.write
    out = ROOT.join("generated/api.schema.json")
    out.dirname.mkpath
    out.write(JSON.pretty_generate(build) + "\n")
    puts "wrote #{out}"
  end
end

ContractBundle.write if $PROGRAM_NAME == __FILE__
