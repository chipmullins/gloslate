module Demo
  # Makes one visitor's demo: a throwaway user ("Sam"), a home with a made-up
  # roommate (Alex) and a one-on-one tab with a made-up friend (Jordan), about a
  # month of history, and a normal session token.
  #
  # Everything goes through the same services the app uses (expenses, bills,
  # payments, requests, statements), so the balances are real ledger math.
  # Demo users have no email, phone or provider, so they can never sign in
  # again, and nothing they do leaves the server (see V1::BaseController.not_in_demo).
  module Create
    VISITOR = "Sam"
    ROOMMATE = "Alex"
    FRIEND = "Jordan"

    module_function

    def call(device: {}, today: Date.current)
      User.transaction do
        me_user = User.create!(demo: true, first_name: VISITOR, onboarded_at: Time.current)
        friend = User.create!(demo: true, first_name: FRIEND, onboarded_at: Time.current)

        home(me_user, today)
        friend_tab(me_user, friend, today)
        date_notifications(me_user, today)

        session, token = Session.issue!(user: me_user, **device.slice(:device_name, :platform, :app_version, :ip))
        { status: "signed_in", token:, session_id: session.id, new_user: true, user: me_user.as_api_json }
      end
    end

    # Rent and internet as recurring bills, groceries and takeout split a few
    # different ways, one payment confirmed, one waiting on you, and a statement.
    def home(me_user, today)
      h = Households::Create.call(user: me_user, name: "Maple St", roommates: [ROOMMATE])
      me = h.members.find_by!(user: me_user)
      alex = h.members.find_by!(display_name: ROOMMATE)

      # Oldest first: lists ordered by when things were added then read newest-first.
      earlier_months(h, me, alex, today)

      # Each bill posts once in the last month (the bill service decides the dates).
      bill(h, me, name: "Rent", cents: 190_000, due_day: 1, category: "rent", today:)
      bill(h, alex, name: "Internet", cents: 7_000, due_day: 12, category: "internet", today:)

      spend(h, me, 8_437, "Kroger", "groceries", today - 27)
      spend(h, me, 14_290, "Costco run", "groceries", today - 23, kind: "percent", weights: { me => 4_000, alex => 6_000 },
                                                                    note: "Most of it was Alex's protein stuff")
      spend(h, alex, 3_850, "Pizza night", "food", today - 19)
      spend(h, me, 3_147, "Cleaning supplies", "household", today - 15, kind: "shares", weights: { me => 1, alex => 2 })
      spend(h, alex, 6_712, "Trader Joe's", "groceries", today - 11)
      spend(h, alex, 2_618, "Air filter + light bulbs", "household", today - 8, kind: "exact", weights: { me => 1_000, alex => 1_618 })
      spend(h, me, 5_206, "Kroger", "groceries", today - 4)
      spend(h, alex, 4_180, "Thai takeout", "food", today - 2)

      # Alex paid their half of rent (you recorded it, so it's confirmed).
      Payments::Mark.call(household: h, actor: me, from: alex, to: me, amount_cents: 95_000, method: "venmo", note: "Rent")

      # Last month's statement, frozen like any other.
      day = today - 2
      day -= 1 while day.day > 28
      h.update!(statement_day: day.day)
      Statements::Generate.build(h, day << 1, day - 1)

      # Alex says they paid the rest: waiting on you to confirm (that squares you up).
      rest = -h.balance_for(alex)[:net_cents]
      Payments::Mark.call(household: h, actor: alex, from: alex, to: me, amount_cents: rest, method: "venmo", note: "The rest") if rest.positive?
      h
    end

    # Three earlier months of everyday spending, so Activity's insights have a
    # history to draw. Each month both of you paid the same total and the odd
    # cents fall evenly, so these months net to zero and today's balances stay
    # exactly what they were.
    EARLIER = {
      3 => [[:me, 7_143, "Kroger", "groceries", 4], [:me, 2_465, "Target", "household", 11],
            [:alex, 5_833, "Trader Joe's", "groceries", 7], [:alex, 3_775, "Chipotle", "food", 15]],
      2 => [[:me, 8_819, "Kroger", "groceries", 3], [:me, 1_427, "Dish soap + sponges", "household", 9],
            [:alex, 6_197, "Aldi", "groceries", 6], [:alex, 4_049, "Pizza night", "food", 13]],
      1 => [[:me, 11_841, "Costco run", "groceries", 2], [:me, 3_619, "Thai takeout", "food", 8],
            [:alex, 10_285, "Kroger", "groceries", 5], [:alex, 1_975, "Paper towels", "household", 10], [:alex, 3_200, "Tacos", "food", 12]]
    }.freeze

    def earlier_months(h, me, alex, today)
      EARLIER.each do |back, items|
        start = (today << back).beginning_of_month
        items.each do |who, cents, description, category, day|
          spend(h, who == :me ? me : alex, cents, description, category, start + (day - 1))
        end
      end
    end

    # A one-on-one with a friend: a few things between you and a request you sent.
    def friend_tab(me_user, friend, today)
      Friendship.connect!(me_user, friend)
      h = Households::StartWithFriend.call(user: me_user, friend:)
      me = h.members.find_by!(user: me_user)
      them = h.members.find_by!(user: friend)

      spend(h, me, 9_600, "Concert tickets", "other", today - 20)
      spend(h, them, 5_430, "Dinner at Bella's", "food", today - 13)
      spend(h, me, 2_340, "Ride home", "other", today - 6)
      Requests::Create.call(household: h, requester: me, recipient: them) if Hometab::Switches.feature?("requests")
      h
    end

    # Everything above happened just now, so the notification list would show one
    # time for all of it. Date each one when its expense or statement happened, and
    # count anything older than a few days as read. (Display only: the ledger,
    # payments and statements keep their real times.)
    def date_notifications(user, today)
      user.notifications.each do |n|
        route = n.data["route"].to_s
        day = if (id = route[%r{\A/expense/([\w-]+)}, 1]) then Expense.find_by(id:)&.spent_on
              elsif (id = route[%r{\A/statements/([\w-]+)}, 1]) then Statement.find_by(id:)&.period_end&.+(1)
              end
        next unless day

        at = day.in_time_zone(ActiveDay::ZONE).change(hour: 18) + (n.id.hash % 180).abs.minutes
        n.update_columns(created_at: at, deliver_after: at, read_at: (at + 1.hour if day < today - 3))
      end
    end

    def spend(h, payer, cents, description, category, spent_on, kind: "equal", weights: nil, note: nil)
      Expenses::Create.call(household: h, actor: payer, payer:, amount_cents: cents, description:, category:, spent_on:, note:,
                            split_kind: kind, split_weights: weights&.transform_keys { _1.id.to_s })
    end

    def bill(h, payer, name:, cents:, due_day:, category:, today:)
      b = Bills::Create.call(household: h, actor: payer, today: today - 30,
                             attrs: { name:, kind: "fixed", amount_cents: cents, due_day:, category:, split_kind: "equal", payer: })
      Bills::Tick.tick_bill(b, today)
      b
    end
  end
end
