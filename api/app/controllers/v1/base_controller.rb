module V1
  class BaseController < ApplicationController
    before_action :authenticate!

    # Actions that would reach someone outside the server (codes, emails, texts,
    # push, other people's accounts) are off for demo users.
    def self.not_in_demo(message, **opts)
      before_action(**opts) do
        render json: { error: message, code: "demo" }, status: :forbidden if current_user.demo?
      end
    end

    private

    attr_reader :current_session

    def current_user = current_session.user

    def authenticate!
      @current_session = Session.authenticate(bearer_token)
      return render(json: { error: "Sign in again" }, status: :unauthorized) unless @current_session
      return render(json: { error: "This account is locked. Contact support." }, status: :forbidden) if current_user.locked?
      if current_user.demo_expired?
        @current_session.revoke!("demo_expired")
        return render(json: { error: "This demo has ended. Start a fresh one any time.", code: "demo_expired" }, status: :unauthorized)
      end

      seen = @current_session.last_seen_at
      if seen.nil? || seen < 5.minutes.ago || seen.in_time_zone(ActiveDay::ZONE).to_date != ActiveDay.today
        @current_session.update_columns(last_seen_at: Time.current, ip: request.remote_ip)
        current_user.update_columns(last_active_at: Time.current)
        ActiveDay.note!(current_user, platform: @current_session.platform)
      end
    end

    def device_params
      params.permit(:device_name, :platform, :app_version).to_h.symbolize_keys.merge(ip: request.remote_ip)
    end
  end
end
