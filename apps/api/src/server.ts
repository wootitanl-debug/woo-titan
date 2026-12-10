import Fastify from "fastify";

const app = Fastify({ logger: true });
const port = Number(process.env.API_PORT ?? 4000);

app.get("/health", async () => ({
  status: "ok",
  service: "woo-titan-api",
  note: "Development scaffold only"
}));

app.listen({ port, host: "0.0.0.0" }).catch((error) => {
  app.log.error(error);
  process.exit(1);
});
