module V1
  # "Try the demo": no sign-up. Each visitor gets their own throwaway user and a
  # seeded household, so nobody sees anyone else's changes. Behind the kill
  # switch like every other /v1 route.
  class DemoController < BaseController
    skip_before_action :authenticate!
    rate_limit to: 5, within: 1.hour, name: "demo",
               with: -> { render json: { error: "You've started a few demos already. Try again in an hour." }, status: :too_many_requests }

    # POST /v1/demo { device_name?, platform? } => same shape as a sign-in
    def create
      render json: Demo::Create.call(device: device_params), status: :created
    end
  end
end
