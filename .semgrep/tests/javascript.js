import AsyncStorage from "@react-native-async-storage/async-storage";

async function vulnerableRequest() {
  // ruleid: nufi.javascript.insecure-http-request
  await fetch("http://api.example.test/data");
  // ruleid: nufi.javascript.insecure-http-request
  await fetch("http://localhost.example.test/data");
  // ruleid: nufi.javascript.insecure-http-request
  await fetch("http://www.w3.org/data");
  // ok: nufi.javascript.insecure-http-request
  await fetch("http://localhost:3000/health");
}

function persistSensitiveValue(token) {
  // ruleid: nufi.javascript.sensitive-plaintext-storage
  AsyncStorage.setItem("access-token", token);
  // ok: nufi.javascript.sensitive-plaintext-storage
  AsyncStorage.setItem("theme", "dark");
}

function evaluateUntrustedResponse(response) {
  const source = response.text();
  // ruleid: nufi.javascript.untrusted-dynamic-code
  eval(source);
  // ruleid: nufi.javascript.untrusted-dynamic-code
  eval(response.data);
  const normalized = source.trim();
  // ruleid: nufi.javascript.untrusted-dynamic-code
  eval(normalized);
  // ok: nufi.javascript.untrusted-dynamic-code
  eval("1 + 1");
}

function evaluateWorkerMessage(event) {
  // ok: nufi.javascript.untrusted-dynamic-code
  eval(event.data);
}

