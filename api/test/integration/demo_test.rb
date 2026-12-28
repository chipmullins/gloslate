require "test_helper"

# "Try the demo": one click, a private seeded household per visitor, nothing
# leaves the server, gone after a day, and never counted anywhere.
class DemoTest < ActionDispatch::IntegrationTest
  include ActiveJob::TestHelper

  PASSWORD = "a long staff password"
  TODAY = Time.zone.local(2026, 12, 18, 14, 0) # fixed so the seeded dates (and bill postings) are the same every run

  setup { travel_to TODAY }

  def start_demo(ip: "203.0.113.7")
    post "/v1/demo", params: { platform: "web", device_name: "Browser" }, env: { "REMOTE_ADDR" => ip }
    assert_response :created
    json
  end

  def demo_home(user) = user.households.find_by!(kind: "home")
  def friend_tab(user) = PaymentRequest.where(household: user.households).order(:created_at).last.household # Jordan's
  def trip(user) = user.households.find_by!(name: "Lake weekend")
  def member(h, name) = h.members.find_by!(display_name: name)

  test "one call makes a signed-in demo user with a home and a friend" do
    res = start_demo
    assert_equal "signed_in", res["status"]
    assert res["user"]["demo"]
    assert_equal (TODAY + 24.hours).iso8601(3), Time.zone.parse(res["user"]["demo_expires_at"]).iso8601(3)

    get "/v1/me", headers: auth(res["token"])
    assert_response :success
    assert_equal "Sam", json["first_name"]
    assert_empty json["identities"], "no email, phone or provider: nothing to send a code to, no way back in"
    assert json["onboarded_at"]

    get "/v1/households", headers: auth(res["token"])
    assert_equal 8, json["data"].size # home, the lake trip, the ski trip, book club, four one-on-ones

    get "/v1/friends", headers: auth(res["token"])
    assert_equal %w[Ava Jordan Marcus Priya], json["data"].map { _1["first_name"] }.sort

    user = User.find(res["user"]["id"])
    assert user.households.all?(&:demo?)
    assert_equal 5, User.where(demo: true).count # Sam and the made-up Jordan, Priya, Ava, Marcus
  end

  test "the trip and the other friends add up to the cent" do
    res = start_demo
    user = User.find(res["user"]["id"])
    t = trip(user)
    assert_equal 5, t.members.count
    assert_equal 12, t.expenses.active.count
    assert_equal %w[equal exact percent shares], t.expenses.distinct.pluck(:split_kind).sort
    t.expenses.each { |e| assert_equal e.amount_cents, e.shares.sum(:share_cents), e.description }
    assert_equal 0, t.members.sum { t.net_position(_1) }
    # Theo sat out the kayaks; only Maya and Ben rode back in Ben's car.
    assert_not t.expenses.find_by!(description: "Kayaks").shares.exists?(member: member(t, "Theo"))
    assert_equal [member(t, "Maya").id, member(t, "Ben").id].sort, t.expenses.find_by!(description: "Gas back (Ben's car)").shares.pluck(:member_id).sort
    assert_equal 1, t.payments.counted.count
    assert_equal 1, t.payments.pending.count

    # who_paid agrees with the ledger: paid and shares both add up to what was spent, and nets match balances.
    w = Households::WhoPaid.call(t)
    spent = t.expenses.active.sum(:amount_cents)
    assert_equal 190_380, spent # $1,903.80
    assert_equal spent, w.sum { _1[:paid_cents] }
    assert_equal spent, w.sum { _1[:share_cents] }
    w.each { assert_equal t.net_position(Member.find(_1[:member_id])), _1[:net_cents] }
    get "/v1/households/#{t.id}", headers: auth(res["token"])
    assert_equal 5, json["data"]["who_paid"].size
    assert_equal "Cabin rental", json["data"]["who_paid"].first["items"].first["description"]

    tabs = user.households.where(kind: "group").select { _1.members.count == 2 }.to_h { |h| [h.members.where.not(user:).first.display_name, h] }
    me_in = ->(h) { h.members.find_by!(user:) }
    assert_equal(-5_580, tabs["Priya"].net_position(me_in.(tabs["Priya"]))) # you owe Priya: 120.00/2 - 8.40/2
    assert_equal 725, tabs["Ava"].net_position(me_in.(tabs["Ava"]))
    assert_equal 725, tabs["Ava"].payments.pending.sole.amount_cents # Ava marked it: waiting on you
    assert_equal 0, tabs["Marcus"].net_position(me_in.(tabs["Marcus"])) # squared up
    assert_equal 3_255, tabs["Jordan"].net_position(me_in.(tabs["Jordan"]))
  end

  test "the ski trip is lopsided and the book club is squared up" do
    user = User.find(start_demo["user"]["id"])
    ski = user.households.find_by!(name: "Ski trip")
    assert_equal 4, ski.members.count
    assert_equal 0, ski.members.sum { ski.net_position(_1) }
    kai = ski.expenses.find_by!(description: "Kai's ski rental")
    assert_equal [[member(ski, "Kai").id, 12_000]], kai.shares.pluck(:member_id, :share_cents) # paid for Kai: all his

    book = user.households.find_by!(name: "Book club")
    assert book.members.all? { book.net_position(_1).zero? }
    assert book.payments.counted.any?
    assert_not book.payments.pending.exists?
  end

  test "the seed adds the oldest months first, so newest-added lists open on this month" do
    travel_back # the real clock: with time frozen every row would be added at the same instant
    home = demo_home(User.find(start_demo["user"]["id"]))
    newest = home.expenses.order(created_at: :desc).limit(5).pluck(:spent_on)
    assert newest.all? { _1 >= Date.current - 31 }, newest.inspect
  end

  test "the demo is for the website only" do
    %w[ios android].each do |platform|
      post "/v1/demo", params: { platform: }
      assert_response :forbidden
    end
    assert_equal 0, User.where(demo: true).count
    start_demo # platform: web
  end

  test "each visitor gets their own copy" do
    a = start_demo
    b = start_demo
    home_a = demo_home(User.find(a["user"]["id"]))
    home_b = demo_home(User.find(b["user"]["id"]))
    refute_equal home_a.id, home_b.id

    get "/v1/households/#{home_b.id}", headers: auth(a["token"])
    assert_response :not_found

    alex = member(home_a, "Alex")
    post "/v1/households/#{home_a.id}/expenses", headers: auth(a["token"]),
         params: { amount_cents: 1_000, payer_id: home_a.members.find_by!(user_id: a["user"]["id"]).id, description: "Mine only", split_kind: "equal" }
    assert_response :created
    assert_equal 0, home_b.expenses.where(description: "Mine only").count
    assert alex
  end

  test "the seed balances add up to the cent" do
    user = User.find(start_demo["user"]["id"])
    home = demo_home(user)
    sam, alex = member(home, "Sam"), member(home, "Alex")

    # Every expense's shares add up to its amount.
    home.expenses.each { |e| assert_equal e.amount_cents, e.shares.sum(:share_cents), e.description }
    assert_equal %w[equal exact percent shares], home.expenses.distinct.pluck(:split_kind).sort

    # Sam paid $2,210.80 (Rent 1,900 + Kroger 84.37 + Costco 142.90 + cleaning 31.47 + Kroger 52.06);
    # Alex paid $243.60 (Internet 70 + pizza 38.50 + Trader Joe's 67.12 + filter 26.18 + Thai 41.80).
    # Alex's shares: 4,218 + 8,574 + 1,925 + 2,098 + 3,356 + 1,618 + 2,603 + 2,090 + 95,000 + 3,500 = 124,982.
    # 24,360 - 124,982 = -100,622, less the $950 confirmed = -5,622.
    recent = home.expenses.where(spent_on: (TODAY.to_date - 30)..)
    assert_equal 221_080, recent.where(payer: sam).sum(:amount_cents)
    assert_equal 24_360, recent.where(payer: alex).sum(:amount_cents)
    assert_equal 124_982, ExpenseShare.where(member: alex, expense: recent).sum(:share_cents)

    # The three earlier months (there for Activity's insights) net to exactly zero.
    earlier = home.expenses.where(spent_on: ...(TODAY.to_date - 30))
    assert_equal 13, earlier.count
    [sam, alex].each do |m|
      assert_equal earlier.where(payer: m).sum(:amount_cents), ExpenseShare.where(member: m, expense: earlier).sum(:share_cents), m.display_name
    end
    assert_equal 5_622, home.net_position(sam)
    assert_equal(-5_622, home.net_position(alex))

    assert_equal ["Rent", "Internet"].sort, home.bills.pluck(:name).sort
    assert_equal 1, home.expenses.where(description: "Rent").count
    assert_equal 1, home.expenses.where(description: "Internet").count

    confirmed = home.payments.counted.sole
    assert_equal [95_000, alex.id, sam.id], [confirmed.amount_cents, confirmed.from_member_id, confirmed.to_member_id]
    pending = home.payments.pending.sole
    assert_equal [5_622, alex.id, sam.id], [pending.amount_cents, pending.from_member_id, pending.to_member_id]

    statement = home.statements.sole
    assert_equal [Date.new(2026, 11, 16), Date.new(2026, 12, 15)], [statement.period_start, statement.period_end]
    assert_equal statement.data["expenses"].sum { _1["amount_cents"] }, statement.data["totals"]["spent_cents"]

    # Confirming Alex's "I paid" squares the home exactly (the clean slate moment).
    token = Session.issue!(user:).last
    post "/v1/payments/#{pending.id}/confirm", headers: auth(token)
    assert_response :success
    assert_equal 0, home.reload.net_position(sam)
    assert_equal 0, home.net_position(alex)

    tab = friend_tab(user)
    me, jordan = tab.members.find_by!(user:), tab.members.find_by!(user: User.find_by!(demo: true, first_name: "Jordan"))
    # Concert 96.00 (Sam) - dinner 54.30 (Jordan) + ride 23.40 (Sam), each split in half.
    assert_equal 3_255, tab.net_position(me)
    assert_equal(-3_255, tab.net_position(jordan))
    request = PaymentRequest.where(household: tab).sole
    assert_equal [3_255, me.id, jordan.id], [request.amount_cents, request.requester_id, request.recipient_id]

    # Notifications read like a month of history, not one burst; only the last few are unread.
    days = user.notifications.map { _1.created_at.in_time_zone(ActiveDay::ZONE).to_date }
    assert days.uniq.size >= 4, days.inspect
    assert user.notifications.unread.count < user.notifications.count

    get "/r/#{request.token}"
    assert_response :success
    assert_includes response.body, "Sam"
  end

  test "made-up people answer: they confirm what you paid and pay what you ask for" do
    demo = start_demo
    user = User.find(demo["user"]["id"])
    auth = { "Authorization" => "Bearer #{demo["token"]}" }

    # You owe Priya $55.80: "I paid" waits a moment, then Priya confirms and you're square.
    priya = user.households.where(kind: "group").find { |h| h.members.any? { _1.display_name == "Priya" } }
    sam, them = member(priya, "Sam"), member(priya, "Priya")
    post "/v1/households/#{priya.id}/payments", params: { to_member_id: them.id, amount_cents: 5_580, method: "venmo" }, headers: auth, as: :json
    assert_response :created
    assert_equal "pending", json["data"]["status"]
    perform_enqueued_jobs
    assert_equal "confirmed", priya.payments.sole.status
    assert_equal 0, priya.reload.net_position(sam)
    assert user.notifications.exists?(kind: "payment_confirmed", title: "Priya confirmed your $55.80")

    # Jordan owes you $32.55: asking gets it marked paid, and you still say whether it arrived.
    jordan = friend_tab(user)
    post "/v1/households/#{jordan.id}/requests", params: { member_id: member(jordan, "Jordan").id }, headers: auth, as: :json
    assert_response :created
    perform_enqueued_jobs
    paid = jordan.payments.sole
    assert_equal ["pending", 3_255, member(jordan, "Sam").id], [paid.status, paid.amount_cents, paid.to_member_id]

    # Asking again while that one waits adds nothing.
    assert_no_difference(-> { jordan.payments.count }) { Demo::Reply.pay(jordan.id, member(jordan, "Jordan").id, member(jordan, "Sam").id) }
  end

  test "nobody answers for a real person" do
    me, friend = User.create!(first_name: "Real"), User.create!(first_name: "Friend")
    Friendship.connect!(me, friend)
    h = Households::StartWithFriend.call(user: me, friend:)
    mine, theirs = h.members.find_by!(user: me), h.members.find_by!(user: friend)
    Expenses::Create.call(household: h, actor: theirs, payer: theirs, amount_cents: 2_000, description: "Lunch", category: "food", spent_on: Date.current, split_kind: "equal")
    payment = Payments::Mark.call(household: h, actor: mine, from: mine, to: theirs, amount_cents: 1_000, method: "cash")
    assert_no_enqueued_jobs(only: DemoReplyJob) { Demo::Reply.to_payment(payment) }
    Demo::Reply.confirm(payment.id)
    assert_equal "pending", payment.reload.status
  end

  test "nothing leaves the server: invites, friends, sign-in methods, codes and push are off" do
    res = start_demo
    h = auth(res["token"])
    user = User.find(res["user"]["id"])
    home = demo_home(user)

    post "/v1/households/#{home.id}/invites", headers: h
    assert_response :forbidden
    assert_equal "demo", json["code"]
    assert_match "Invites are off in the demo", json["error"]

    post "/v1/friends", headers: h, params: { token: "anything" }
    assert_response :forbidden
    get "/v1/friends/preview", headers: h, params: { token: "anything" }
    assert_response :forbidden
    post "/v1/friends/link", headers: h
    assert_response :forbidden

    post "/v1/identities", headers: h, params: { destination: "visitor@example.com", code: "123456" }
    assert_response :forbidden
    post "/v1/identities", headers: h, params: { provider: "google", id_token: "x" }
    assert_response :forbidden
    post "/v1/identities/glofly/start", headers: h, params: { redirect_uri: "https://app.gloslate.app/auth/glofly" }
    assert_response :forbidden

    assert_no_enqueued_emails do
      post "/v1/auth/codes", headers: h, params: { destination: "(859) 555-0199" }
      post "/v1/auth/codes", headers: h, params: { destination: "visitor@example.com" }
    end
    assert_response :forbidden
    assert_empty Auth::Sms.deliveries
    assert_equal 0, SignInCode.count

    post "/v1/notifications/test", headers: h
    assert_response :forbidden

    patch "/v1/session", headers: h, params: { push_token: "ExponentPushToken[demo]" }
    assert_response :no_content
    assert_nil user.sessions.sole.push_token

    # In-app notifications are fine; push delivery skips them.
    assert user.notifications.any?
    Notifications::Deliver.sent.clear
    Notifications::Deliver.run(Time.current + 2.hours)
    assert_empty Notifications::Deliver.sent
    assert user.notifications.reload.all? { _1.skipped_reason == "demo" || _1.sent_at.nil? }

    # Things that stay inside the server still work: a request link and its public page.
    tab = friend_tab(user)
    post "/v1/households/#{tab.id}/expenses", headers: h,
         params: { amount_cents: 2_000, payer_id: tab.members.find_by!(user:).id, description: "Coffee", split_kind: "equal" }
    assert_response :created
  end

  test "demo data never mixes with real data" do
    demo = start_demo
    demo_user = User.find(demo["user"]["id"])
    real = sign_in_by_phone
    real_user = User.find(real["user"]["id"])

    # A demo user can't join a real tab...
    post "/v1/households", headers: auth(real["token"]), params: { name: "Real home", roommates: ["Pat"] }
    assert_response :created
    real_home = Household.find(json["data"]["id"])
    refute real_home.demo?
    post "/v1/households/#{real_home.id}/invites", headers: auth(real["token"])
    invite_token = json["data"]["token"]
    post "/v1/invites/#{invite_token}/accept", headers: auth(demo["token"])
    assert_response :forbidden
    refute real_home.members.exists?(user: demo_user)

    # ...and a real person can never land in a demo household, whatever the path.
    demo_home_record = demo_home(demo_user)
    invite = Invite.create!(household: demo_home_record, created_by: member(demo_home_record, "Sam"))
    post "/v1/invites/#{invite.token}/accept", headers: auth(real["token"])
    assert_response :unprocessable_content
    refute demo_home_record.members.exists?(user: real_user)
    assert_raises(ActiveRecord::RecordInvalid) { demo_home_record.members.create!(user: real_user, display_name: "Pat") }

    # A demo user's friend link doesn't work for real people, and no friendship can cross over.
    jordan = User.find_by!(demo: true, first_name: "Jordan")
    jordan.friend_link_token!
    post "/v1/friends", headers: auth(real["token"]), params: { token: jordan.friend_token }
    assert_response :unprocessable_content
    assert_raises(ActiveRecord::RecordInvalid) { Friendship.connect!(real_user, demo_user) }
    assert_equal 0, Friendship.where(user: real_user).count

    # Anything a demo user starts is demo data too.
    post "/v1/households", headers: auth(demo["token"]), params: { name: "Trip", kind: "group", roommates: ["Kai"] }
    assert_response :created
    assert Household.find(json["data"]["id"]).demo?
  end

  test "the demo ends after 24 hours and can't be signed back into" do
    res = start_demo
    user = User.find(res["user"]["id"])

    travel 23.hours + 59.minutes
    get "/v1/me", headers: auth(res["token"])
    assert_response :success

    travel 2.minutes
    get "/v1/me", headers: auth(res["token"])
    assert_response :unauthorized
    assert_equal "demo_expired", json["code"]
    assert_equal "demo_expired", user.sessions.sole.revoked_reason

    get "/v1/households", headers: auth(res["token"])
    assert_response :unauthorized
    assert_empty user.identities, "no sign-in method exists for a demo user"

    # Expired demos stay in place (the ledger is append-only); nothing was deleted.
    assert demo_home(user).expenses.any?
  end

  test "demo creation is rate limited per IP and sits behind the kill switch" do
    5.times { start_demo(ip: "198.51.100.1") }
    post "/v1/demo", env: { "REMOTE_ADDR" => "198.51.100.1" }
    assert_response :too_many_requests
    start_demo(ip: "198.51.100.2") # a different visitor is fine

    travel 61.minutes
    start_demo(ip: "198.51.100.1")

    Hometab::Switches.set_pause!(on: true, message: "Back soon")
    post "/v1/demo", env: { "REMOTE_ADDR" => "198.51.100.3" }
    assert_response :service_unavailable
    assert_equal "paused", json["code"]
  end

  test "Control lists and every count leave demo data out, with a Demo filter to see it" do
    real = sign_in_by_phone
    post "/v1/households", headers: auth(real["token"]), params: { name: "Real home", roommates: ["Pat"] }
    real_home = Household.find(json["data"]["id"])
    log!(real_home, real_home.members.find_by!(user_id: real["user"]["id"]), 5_000)

    before = Control::Stats.dashboard
    insights_before = Control::Stats.insights
    events_before = AnalyticsEvent.count

    demo = start_demo
    demo_user = User.find(demo["user"]["id"])
    travel 6.minutes # a fresh session only records a visit after 5 minutes
    get "/v1/me", headers: auth(demo["token"])
    assert_response :success
    post "/v1/households/#{demo_home(demo_user).id}/expenses", headers: auth(demo["token"]),
         params: { amount_cents: 1_234, payer_id: member(demo_home(demo_user), "Sam").id, description: "Snacks", split_kind: "equal" }
    assert_response :created

    assert_equal events_before, AnalyticsEvent.count, "no analytics_events for demo users or households"
    assert_equal 0, ActiveDay.where(user_id: User.where(demo: true).select(:id)).count, "no active_days for demo users"

    after = Control::Stats.dashboard
    %i[accounts accounts_this_week active_today tabs friendships expenses_today expenses_today_cents month series].each do |k|
      assert_equal before[k], after[k], k
    end
    assert_equal before[:new_accounts].map { _1[:id] }, after[:new_accounts].map { _1[:id] }
    insights_after = Control::Stats.insights
    %i[active funnel cohorts features platforms money].each { |k| assert_equal insights_before[k], insights_after[k], k }

    staff = StaffUser.create!(email: "admin@harborworks.test", name: "Admin", role: "admin", password: PASSWORD)
    post "/control/sign-in", params: { email: staff.email, password: PASSWORD, otp: Hometab::Totp.code_at(staff.otp_secret, Time.now.to_i / 30) }
    assert_redirected_to "/control"

    get "/control/accounts"
    assert_response :success
    refute_includes response.body, control_account_path(demo_user)
    assert_includes response.body, control_account_path(real["user"]["id"])
    get "/control/accounts", params: { filter: "demo" }
    assert_includes response.body, control_account_path(demo_user)
    refute_includes response.body, control_account_path(real["user"]["id"])

    get "/control/tabs"
    refute_includes response.body, control_tab_path(demo_home(demo_user))
    assert_includes response.body, control_tab_path(real_home)
    get "/control/tabs", params: { demo: 1 }
    assert_includes response.body, control_tab_path(demo_home(demo_user))
    refute_includes response.body, control_tab_path(real_home)

    get "/control"
    assert_response :success

    travel 31.seconds
    post "/admin/v1/session", params: { email: staff.email, password: PASSWORD, otp: Hometab::Totp.code_at(staff.otp_secret, Time.now.to_i / 30) }
    staff_token = json["token"]
    get "/admin/v1/users", headers: auth(staff_token)
    refute_includes json["data"].map { _1["id"] }, demo_user.id
    get "/admin/v1/users", headers: auth(staff_token), params: { demo: 1 }
    assert_includes json["data"].map { _1["id"] }, demo_user.id
    get "/admin/v1/dashboard", headers: auth(staff_token)
    assert_equal User.real.active.count, json["data"]["totals"]["users"]
    assert_equal Household.real.count, json["data"]["totals"]["households"]
  end
end
