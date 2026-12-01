class GreenTickApi {
  constructor() {
    this.name = "greenTickApi";
    this.displayName = "GreenTick API";
    this.documentationUrl = "https://docs.greentick.ai/developers/authentication";
    this.properties = [
      {
        displayName: "API Key",
        name: "apiKey",
        type: "string",
        typeOptions: { password: true },
        default: "",
        required: true,
        description:
          "From GreenTick → Developer. Starts with gt_live_. Each key belongs to one WhatsApp Business account.",
      },
      {
        displayName: "API Base URL",
        name: "baseUrl",
        type: "string",
        default: "https://api.greentick.ai",
        required: true,
        description: "Leave the default for production. Do not include /v1.",
      },
    ];
    this.test = {
      request: {
        baseURL: "={{$credentials.baseUrl.replace(/\\/$/, '')}}",
        url: "/v1/api-key",
        method: "GET",
        headers: {
          Authorization: "=Bearer {{$credentials.apiKey}}",
        },
      },
    };
  }
}

module.exports = { GreenTickApi };
