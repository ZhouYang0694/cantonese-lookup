import {workerApi} from "./service.mjs";

// Deploy only this entry point for Pages. The invitation worker remains independent.
export default {
  fetch(request,env,ctx) {
    return workerApi(request,env,env.SITE_ORIGIN,ctx);
  }
};
