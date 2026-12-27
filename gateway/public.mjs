import {api} from "./service.mjs";

// Deploy only this entry point for Pages. The invitation worker remains independent.
export default {
  fetch(request,env) {
    return api(request,env,env.SITE_ORIGIN);
  }
};
