import test from "node:test";
import assert from "node:assert/strict";
import * as http from "node:http";
import { fetchJson, fetchText, DcHttpError } from "../src/integrations/dc-http/dc-fetch.ts";

test("dc-fetch-ssrf: blocks direct requests to loopback and cloud metadata by default", async () => {
  const privateUrls = [
    "http://127.0.0.1:8080/secret",
    "http://169.254.169.254/latest/meta-data",
    "http://10.0.0.15/internal",
    "http://192.168.1.1/router",
    "http://localhost:3000/api",
  ];

  for (const url of privateUrls) {
    await assert.rejects(
      async () => {
        await fetchText(url);
      },
      (err: unknown) => {
        assert.ok(err instanceof DcHttpError);
        assert.ok(
          err.message.includes("SSRF") ||
          err.message.includes("loopback") ||
          err.message.includes("privada") ||
          err.message.includes("denegado"),
          `Expected SSRF error message for ${url}, got: ${(err as Error).message}`
        );
        return true;
      }
    );
  }
});

test("dc-fetch-ssrf: blocks HTTP redirects pointing to private IPs or metadata endpoints", async () => {
  // Servidor de prueba local que responde con una redirección maliciosa hacia cloud metadata
  const server = http.createServer((req, res) => {
    if (req.url === "/benign-redirect-to-metadata") {
      res.writeHead(302, {
        Location: "http://169.254.169.254/latest/meta-data",
      });
      res.end();
      return;
    }
    if (req.url === "/hello.txt") {
      res.writeHead(200, { "Content-Type": "text/plain" });
      res.end("Hello from safe local server!");
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const port = address.port;

  try {
    // Intentamos hacer fetch permitiendo la red privada inicial, pero exigiendo protección anti-SSRF en redirecciones
    const initialUrl = `http://127.0.0.1:${port}/benign-redirect-to-metadata`;

    await assert.rejects(
      async () => {
        await fetchText(initialUrl, {
          allowPrivateNetwork: true, // Permitimos el origen para la prueba
          enforceSsrfProtection: true, // Pero bloqueamos si redirige a metadata no permitida
        });
      },
      (err: unknown) => {
        assert.ok(err instanceof DcHttpError);
        assert.ok(
          err.message.includes("SSRF protection blocked redirect") ||
          err.message.includes("privada") ||
          err.message.includes("denegado"),
          `Expected redirect SSRF block, got: ${(err as Error).message}`
        );
        return true;
      }
    );

    // Verificamos que fetchText funciona correctamente con endpoints permitidos
    const okText = await fetchText(`http://127.0.0.1:${port}/hello.txt`, {
      allowPrivateNetwork: true,
    });
    assert.equal(okText, "Hello from safe local server!");
  } finally {
    server.close();
  }
});
