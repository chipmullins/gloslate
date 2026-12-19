require "test_helper"

# Activity's spending insights, Add expense's split suggestions, and the
# "Under the hood" page.
class InsightsTest < ActionDispatch::IntegrationTest
  setup { travel_to Time.zone.local(2026, 12, 18, 14, 0) }

  def home_with_history
    res = sign_in_by_phone
    post "/v1/households", headers: auth(res["token"]), params: { name: "Elm St", roommates: ["Pat"] }
    home = Household.find(json["data"]["id"])
    me = home.members.find_by!(user_id: res["user"]["id"])
    pat = home.members.find_by!(display_name: "Pat")
    [res["token"], home, me, pat]
  end

  test "insights group each month's everyday spending by category, keep bills apart, and name the biggest change" do
    token, home, me, pat = home_with_history
    log!(home, me, 4_000, category: "groceries", spent_on: Date.new(2026, 10, 25), split_kind: "equal")
    log!(home, pat, 3_001, category: "food", spent_on: Date.new(2026, 10, 30), split_kind: "equal")
    log!(home, me, 9_000, category: "groceries", spent_on: Date.new(2026, 12, 2), split_kind: "equal")
    log!(home, me, 150_000, category: "rent", spent_on: Date.new(2026, 12, 1), split_kind: "equal")

    get "/v1/households/#{home.id}/insights", headers: auth(token)
    assert_response :success
    months = json["data"]["months"]
    assert_equal %w[2026-10 2026-11 2026-12], months.map { _1["month"] }, "starts where the history starts"
    oct, _nov, dec = months
    assert_equal({ "food" => 3_001, "groceries" => 4_000, "household" => 0, "other" => 0 }, oct["by_category"])
    assert_equal 7_001, oct["everyday_cents"]
    assert_equal 9_000, dec["everyday_cents"]
    assert_equal 150_000, dec["bills_cents"]
    assert_equal 4_500 + 75_000, dec["mine_cents"]
    # Groceries: 90.00 in the last 30 days against 40.00 in the 30 before.
    assert_equal "Groceries are up 125% from the 30 days before", json["data"]["headline"]["text"]
  end

  test "a new tab has no headline and only two empty months" do
    token, home, = home_with_history
    get "/v1/households/#{home.id}/insights", headers: auth(token)
    assert_equal 2, json["data"]["months"].size
    assert_nil json["data"]["headline"]
  end

  test "insights only for people in the tab" do
    _, home, = home_with_history
    other = sign_in_by_phone("(859) 555-0177")
    get "/v1/households/#{home.id}/insights", headers: auth(other["token"])
    assert_response :not_found
  end

  test "suggest offers the last uneven split used for the same name" do
    token, home, me, pat = home_with_history
    weights = { me.id => 4_000, pat.id => 6_000 }.transform_keys(&:to_s)
    log!(home, me, 14_290, description: "Costco run", split_kind: "percent", split_weights: weights, spent_on: Date.new(2026, 11, 20))
    log!(home, me, 5_000, description: "Kroger", split_kind: "equal")

    get "/v1/households/#{home.id}/expenses/suggest", headers: auth(token), params: { description: "  costco RUN " }
    assert_equal "percent", json["data"]["split_kind"]
    assert_equal "other", json["data"]["category"]
    assert_equal weights, json["data"]["split_weights"]
    assert_equal [me.id, pat.id].sort, json["data"]["participant_ids"].sort

    get "/v1/households/#{home.id}/expenses/suggest", headers: auth(token), params: { description: "Kroger" }
    assert_nil json["data"], "an even split needs no suggestion"
    get "/v1/households/#{home.id}/expenses/suggest", headers: auth(token), params: { description: "Co" }
    assert_nil json["data"]
  end

  test "suggest skips a split with someone who moved out" do
    token, home, me, pat = home_with_history
    log!(home, me, 9_000, description: "Costco run", split_kind: "shares", split_weights: { me.id => 1, pat.id => 2 }.transform_keys(&:to_s))
    pat.update!(left_at: Time.current)
    get "/v1/households/#{home.id}/expenses/suggest", headers: auth(token), params: { description: "Costco run" }
    assert_nil json["data"]
  end

  test "the demo has months of history and a tour; real users get no tour" do
    post "/v1/demo"
    demo = json
    tour = demo["user"]["demo_tour"]
    %w[home_id roommate_id pending_payment_id statement_id friend_tab_id request_url].each { assert tour[_1].present?, _1 }
    assert_equal "Alex", tour["roommate_name"]

    get "/v1/households/#{tour['home_id']}/insights", headers: auth(demo["token"])
    assert_operator json["data"]["months"].size, :>=, 4
    assert json["data"]["headline"]

    real = sign_in_by_phone
    assert_nil real["user"]["demo_tour"]
  end

  test "the under the hood page explains the money model" do
    get "/under-the-hood"
    assert_response :success
    assert_includes response.body, "How Gloslate handles money"
    assert_includes response.body, "ledger_events"
    get "/sitemap.xml"
    assert_includes response.body, "/under-the-hood"
  end
end
