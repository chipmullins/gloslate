module Demo
  # Where the "Try this" guide on the demo banner sends a visitor: the moments
  # that show Gloslate off. Only ever built for demo users.
  module Tour
    module_function

    def links(user)
      home = user.households.homes.first
      return {} unless home

      me = home.members.find_by(user:)
      roommate = home.members.current.where.not(id: me&.id).first
      pending = home.payments.pending.where(to_member: me).order(:marked_at).first
      # The request you sent (to Jordan): its tab is the one-on-one the guide opens.
      request = PaymentRequest.where(household: user.households.where(kind: "group")).order(:created_at).last
      tab = request&.household
      trip = user.households.where(kind: "group").joins(:members).group("households.id").having("count(members.id) > 2").order(:created_at).first
      # Someone you owe, for "Settle up": the one-on-one you owe the most in.
      owe = user.members.current.includes(household: :members).select { _1.household.kind == "group" && _1.household.members.size == 2 }
                .map { |m| [m, m.household.net_position(m)] }.select { _2.negative? }.min_by(&:last)&.first
      owe_to = owe && owe.household.members.find { _1.id != owe.id }
      {
        owe_tab_id: owe&.household_id,
        owe_member_id: owe&.id,
        owe_to_id: owe_to&.id,
        owe_name: owe_to&.first_name,
        home_id: home.id,
        roommate_id: roommate&.id,
        roommate_name: roommate&.first_name,
        pending_payment_id: pending&.id,
        statement_id: home.statements.order(:period_end).last&.id,
        friend_tab_id: tab&.id,
        trip_id: trip&.id,
        request_url: request && "/r/#{request.token}"
      }.compact
    end
  end
end
