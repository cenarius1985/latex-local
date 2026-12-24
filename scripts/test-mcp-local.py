import asyncio, sys, secrets, threading, json
from http.server import BaseHTTPRequestHandler,HTTPServer
from mcp.client.stdio import stdio_client,StdioServerParameters
from mcp.client.session import ClientSession
key='lx_'+secrets.token_urlsafe(32)
class Handler(BaseHTTPRequestHandler):
 def do_GET(self):
  assert self.headers.get('Authorization')=='Bearer '+key
  assert self.path=='/api/terminal/project'
  self.send_response(200)
  self.send_header('Content-Type','application/json')
  self.end_headers()
  self.wfile.write(b'{"proyecto":"demo","config":{"main_file":"principal.tex"}}')
 def log_message(self,*args): pass
async def run():
 with HTTPServer(('127.0.0.1',0),Handler) as http:
  threading.Thread(target=http.serve_forever,daemon=True).start()
  profile='LATEX_MCP_'+secrets.token_hex(16).upper()
  config=StdioServerParameters(command=sys.executable,args=['tools/mcp_local.py'],env={'LATEX_LOCAL_API_KEY':'lx_unused','LATEX_MCP_KEY_NAME':profile,profile:key,'LATEX_LOCAL_URL':'http://127.0.0.1:'+str(http.server_port)})
  async with stdio_client(config) as (reader,writer):
   async with ClientSession(reader,writer) as client:
    await client.initialize()
    tools=await client.list_tools()
    print(sorted(t.name for t in tools.tools))
    result=await client.call_tool("project_info",{})
    assert 'principal.tex' in str(result)
    print("MCP stdio OK")
  http.shutdown()
asyncio.run(run())
