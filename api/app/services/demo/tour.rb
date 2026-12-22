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
      {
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
