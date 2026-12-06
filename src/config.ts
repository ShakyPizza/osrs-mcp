import { config } from "dotenv";
import { fileURLToPath } from "node:url";

// Works from src/ and dist/, regardless of the MCP host's working directory.
// Explicit host environment variables take precedence; stdout belongs to MCP.
config({ path: fileURLToPath(new URL("../.env", import.meta.url)), quiet: true });
