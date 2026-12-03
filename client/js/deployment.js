/** Shared frontend/backend URL selection for browser code and Node tests. */
(function (root) {
  const DEPLOYED_BACKEND_URL = "https://judgement-backend-68ms.onrender.com";

  function isLocalExpressHost(location) {
    return (
      ["localhost", "127.0.0.1"].includes(location.hostname) &&
      location.port === "3000"
    );
  }

  function selectBackendUrl(location, override) {
    return (
      override ||
      (isLocalExpressHost(location)
        ? location.origin
        : DEPLOYED_BACKEND_URL)
    );
  }

  function selectGameLink(location, lanUrl) {
    return isLocalExpressHost(location) && lanUrl
      ? lanUrl
      : location.origin;
  }

  const deployment = {
    DEPLOYED_BACKEND_URL,
    isLocalExpressHost,
    selectBackendUrl,
    selectGameLink,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = deployment;
  }
  if (root) root.JudgementDeployment = deployment;
})(typeof window !== "undefined" ? window : globalThis);
