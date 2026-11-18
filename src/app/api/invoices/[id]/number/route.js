import { api, json, params } from '@/lib/http';
import { renumberInvoice } from '@/lib/services/invoices';
export const PUT = api(async (request, context, user) => renumberInvoice(user, (await params(context)).id, await json(request)));
