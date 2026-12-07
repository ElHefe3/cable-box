require "test_helper"

class SearchTest < ActionDispatch::IntegrationTest
  JSON_HEADERS = { "Content-Type" => "application/json" }.freeze

  def make_item(attrs)
    post "/items", params: attrs.to_json, headers: device.merge(JSON_HEADERS)
    response.parsed_body["id"]
  end

  def ids(path, params = {})
    get path, params: params, headers: device
    response.parsed_body.fetch(path.delete_prefix("/")).map { _1["id"] }
  end

  test "items are found by text in name, notes, type and the agent's result, ignoring case" do
    usb = make_item(name: "Desk USB-C lead", notes: "braided")
    hdmi = make_item(name: "Monitor cable", cable_type: "HDMI")
    upload
    photo_item = response.parsed_body["id"]
    post "/jobs/claim", headers: agent
    job_id = response.parsed_body["id"]
    result = { job_id: job_id, status: "identified", cable: { type: "Ethernet patch", likely_standard: "Cat6" } }
    post "/jobs/#{job_id}/result", params: result.to_json, headers: agent.merge(JSON_HEADERS)

    assert_equal [ usb ], ids("/items", q: "usb-c")
    assert_equal [ usb ], ids("/items", q: "BRAIDED")
    assert_equal [ hdmi ], ids("/items", q: "hdmi")
    assert_equal [ photo_item ], ids("/items", q: "cat6")
    assert_empty ids("/items", q: "no such thing")
  end

  test "search text is matched literally, not as a pattern" do
    odd = make_item(name: "100% cotton braid")
    make_item(name: "plain")
    assert_equal [ odd ], ids("/items", q: "100%")
    assert_equal [ odd ], ids("/items", q: "%"), "only the item that really contains a percent sign matches"
    assert_empty ids("/items", q: "_"), "an underscore is not a one-letter wildcard"
    assert_empty ids("/items", q: "c_tton")
  end

  test "items can be filtered by box, disposition and status, and combined with text" do
    post "/boxes", params: { label: "Desk" }.to_json, headers: device.merge(JSON_HEADERS)
    box_id = response.parsed_body["id"]
    keep = make_item(name: "A lead")
    other = make_item(name: "B lead")
    patch "/items/#{keep}", params: { disposition: "keep", box_id: box_id }.to_json, headers: device.merge(JSON_HEADERS)

    assert_equal [ keep ], ids("/items", box_id: box_id)
    assert_equal [ keep ], ids("/items", disposition: "keep")
    assert_equal [ other ], ids("/items", disposition: "undecided")
    assert_equal [ keep ], ids("/items", q: "lead", disposition: "keep")
    assert_equal [], ids("/items", q: "B", box_id: box_id)
  end

  test "items can be filtered to those in no box, and to any decision, and the filters combine" do
    post "/boxes", params: { label: "Desk" }.to_json, headers: device.merge(JSON_HEADERS)
    box_id = response.parsed_body["id"]
    boxed = make_item(name: "Boxed")
    loose_keep = make_item(name: "Loose keep")
    loose_open = make_item(name: "Loose open")
    patch "/items/#{boxed}", params: { disposition: "keep", box_id: box_id }.to_json, headers: device.merge(JSON_HEADERS)
    patch "/items/#{loose_keep}", params: { disposition: "keep" }.to_json, headers: device.merge(JSON_HEADERS)

    assert_equal [ loose_keep ], ids("/items", box_id: "none", disposition: "keep")
    assert_equal [ loose_open, loose_keep ].sort, ids("/items", box_id: "none").sort
    assert_equal [ boxed, loose_keep ].sort, ids("/items", disposition: "decided").sort
    assert_equal [ loose_keep ], ids("/items", box_id: "none", disposition: "decided")
  end

  test "items can be read a page at a time with limit and offset, with no repeats and no gaps" do
    made = 5.times.map { |n| make_item(name: "Page #{n}") }
    first = ids("/items", limit: 2)
    second = ids("/items", limit: 2, offset: 2)
    third = ids("/items", limit: 2, offset: 4)
    assert_equal [ 2, 2, 1 ], [ first.size, second.size, third.size ]
    assert_equal made.sort, (first + second + third).sort
    assert_equal [], ids("/items", limit: 2, offset: 5)
  end

  test "boxes are found by label, description or code" do
    post "/boxes", params: { label: "Desk cables", description: "USB and HDMI" }.to_json, headers: device.merge(JSON_HEADERS)
    desk = response.parsed_body
    post "/boxes", params: { label: "Workshop" }.to_json, headers: device.merge(JSON_HEADERS)

    assert_equal [ desk["id"] ], ids("/boxes", q: "hdmi")
    assert_equal [ desk["id"] ], ids("/boxes", q: "DESK")
    assert_equal [ desk["id"] ], ids("/boxes", q: desk["code"].downcase)
  end

  test "a search never returns more than a page and says so" do
    get "/items", params: { q: "", limit: 1 }, headers: device
    assert_response :success
    assert_equal 1, response.parsed_body["limit"]
  end
end
