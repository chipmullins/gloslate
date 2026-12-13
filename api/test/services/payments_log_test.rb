require "test_helper"

class PaymentsLogTest < ActiveSupport::TestCase
  def log_for(home, me, **opts) = Payments::Log.call(household: home, me:, **opts)

  test "each payment shows the slate right after it, not today's balance" do
    home, chip, cole = make_home("Chip", "Cole")
    travel_to(Time.zone.local(2026, 12, 1, 9)) { log!(home, cole, 100_00) }      # Chip owes Cole $50
    first = travel_to(Time.zone.local(2026, 12, 2, 9)) do
      Payments::Mark.call(household: home, actor: cole, from: chip, to: cole, amount_cents: 20_00, method: "cash") # Cole records it: confirmed
    end
    travel_to(Time.zone.local(2026, 12, 3, 9)) { log!(home, cole, 40_00) }       # +$20 owed
    second = travel_to(Time.zone.local(2026, 12, 4, 9)) do
      Payments::Mark.call(household: home, actor: cole, from: chip, to: cole, amount_cents: 50_00, method: "cash")
    end

    rows = log_for(home, chip)
    assert_equal [second.id, first.id], rows.map { _1[:id] }, "newest first"
    assert_equal 0, rows[0][:slate_after_cents], "clean slate after the second"
    assert_equal(-30_00, rows[1][:slate_after_cents], "after the first, Chip still owed $30")
    assert_equal cole.id, rows[0][:other_member_id]
    assert_equal "pair", rows[0][:slate_scope]

    # From Cole's side the signs flip.
    assert_equal 30_00, log_for(home, cole).last[:slate_after_cents]
  end

  test "editing an older expense changes the replay" do
    home, chip, cole = make_home("Chip", "Cole")
    e = travel_to(Time.zone.local(2026, 12, 1, 9)) { log!(home, cole, 100_00) }
    travel_to(Time.zone.local(2026, 12, 2, 9)) do
      Payments::Mark.call(household: home, actor: cole, from: chip, to: cole, amount_cents: 50_00, method: "cash")
    end
    assert_equal 0, log_for(home, chip).first[:slate_after_cents]

    Expenses::Update.call(expense: e, actor: cole, amount_cents: 120_00)
    assert_equal(-10_00, log_for(home, chip).first[:slate_after_cents])
  end

  test "pending shows the slate once confirmed; questioned shows none" do
    home, chip, cole = make_home("Chip", "Cole")
    log!(home, cole, 60_00)
    pending = Payments::Mark.call(household: home, actor: chip, from: chip, to: cole, amount_cents: 30_00, method: "venmo")
    assert_equal "pending", pending.status
    assert_equal 0, log_for(home, chip).first[:slate_after_cents]

    Payments::Respond.dispute!(payment: pending, actor: cole, note: "not yet")
    assert_nil log_for(home, chip).first[:slate_after_cents]
  end

  test "only your payments, filtered by person and year" do
    home, chip, cole, jo = make_home("Chip", "Cole", "Jo", simplify_debts: false)
    log!(home, chip, 90_00)
    Payments::Mark.call(household: home, actor: chip, from: cole, to: chip, amount_cents: 30_00, method: "cash")
    Payments::Mark.call(household: home, actor: chip, from: jo, to: chip, amount_cents: 30_00, method: "cash")

    assert_equal 2, log_for(home, chip).size
    assert_equal 1, log_for(home, chip, member_id: jo.id).size
    assert_equal 1, log_for(home, cole).size, "Cole doesn't see Jo's payment"
    assert_equal 0, log_for(home, chip, year: 2020).size
    assert_equal [0, 0], log_for(home, chip).map { _1[:slate_after_cents] }, "each pair is square"
  end

  test "with simplify on (3+), the slate is your whole position in the tab" do
    home, chip, cole, jo = make_home("Chip", "Cole", "Jo", simplify_debts: true)
    log!(home, chip, 90_00) # Cole and Jo each owe Chip $30
    Payments::Mark.call(household: home, actor: chip, from: cole, to: chip, amount_cents: 30_00, method: "cash")
    row = log_for(home, chip).first
    assert_equal "tab", row[:slate_scope]
    assert_equal 30_00, row[:slate_after_cents], "Jo still owes Chip $30"
  end
end
