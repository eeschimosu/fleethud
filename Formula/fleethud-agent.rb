class FleethudAgent < Formula
  desc "Read-only telemetry collector and fleet hub for FleetHUD"
  homepage "https://fleethud.iglustar.io"
  url "https://github.com/eeschimosu/fleethud.git",
      revision: "a506e19e7a38cd0d4ed511b0e389f1db5e07096e"
  version "0.3.0"
  license "MIT"
  head "https://github.com/eeschimosu/fleethud.git", branch: "main"

  depends_on "go" => :build

  def install
    ENV["CGO_ENABLED"] = "0"
    cd "agent" do
      system "go", "build", *std_go_args(ldflags: "-s -w -X main.version=#{version}"), "./cmd/fleethud-agent"
    end
    (buildpath/"fleet.json").write <<~JSON
      {
        "name": "My fleet",
        "peers": []
      }
    JSON
    (etc/"fleethud").install "fleet.json"
  end

  service do
    run [opt_bin/"fleethud-agent", "--fleet-file", etc/"fleethud/fleet.json"]
    keep_alive true
    environment_variables PATH: std_service_path_env
    error_log_path var/"log/fleethud-agent.log"
  end

  test do
    port = free_port
    pid = spawn bin/"fleethud-agent", "--listen", "127.0.0.1:#{port}", "--fleet-file", etc/"fleethud/fleet.json"
    begin
      output = shell_output("curl -fsS --retry 10 --retry-connrefused http://127.0.0.1:#{port}/v1/fleet")
      assert_equal 1, JSON.parse(output)["hosts"].length
    ensure
      Process.kill "TERM", pid
      Process.wait pid
    end
  end
end
