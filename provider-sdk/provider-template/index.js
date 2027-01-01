// Classic Content Script. Build injects the JSON as a literal before registration.
((root) => {
  const spec = /* PROVIDER_SPEC */ null;
  if (!spec) throw new Error("Build the provider before loading it");
  const page = root.buildProviderPage(spec, root.document);
  root.ProviderSDK.register(spec, page, root.WebBridgeResponseText, root.WebBridgePageProviders);
  delete root.buildProviderPage;
})(globalThis);
