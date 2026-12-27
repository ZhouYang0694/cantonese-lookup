// Node's bundled SQLite runs the exact statements used by the D1 Worker.
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
export function localDB() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(readFileSync(new URL("../gateway/schema.sql",import.meta.url),"utf8"));
  return {
    prepare(sql) {
      const statement=sqlite.prepare(sql);
      return {bind(...args) { return {
        async run() { return {meta:statement.run(...args)}; },
        async first() { return statement.get(...args); }
      }; }};
    },
    close:()=>sqlite.close()
  };
}
