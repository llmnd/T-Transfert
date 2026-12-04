import authStyles from "./auth.module.css";
import clientStyles from "./client.module.css";
import sharedStyles from "./shared.module.css";
import staffStyles from "./staff.module.css";
import transferStyles from "./transfers.module.css";

const styles: Record<string, string> = {};

for (const moduleStyles of [sharedStyles, authStyles, clientStyles, staffStyles, transferStyles]) {
  for (const [name, className] of Object.entries(moduleStyles)) {
    styles[name] = styles[name] ? `${styles[name]} ${className}` : className;
  }
}

export default styles;
