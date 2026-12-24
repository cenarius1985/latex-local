export const puente = 'mcp_local.py';
export const variable = (id:string) => 'LATEX_MCP_' + id.replaceAll('-','').toUpperCase();

export function perfil(id:string, ruta:string, origen:string, cliente:string) {
  const key = variable(id);
  if (!/^LATEX_MCP_[A-F0-9]{32}$/.test(key)) throw Error('ID');
  const nombre = 'latex_' + key.slice(-12).toLowerCase();
  const env = { LATEX_LOCAL_URL: origen, LATEX_MCP_KEY_NAME:key };
  const args = [ruta.trim()];
  if (cliente === 'Codex') return {
    nombre:nombre+'.toml',
    texto:[`[mcp_servers.${nombre}]`,'command = "python"','args = '+JSON.stringify(args),
      'env_vars = '+JSON.stringify([key,'LATEX_MCP_UPLOAD_DIR']),`[mcp_servers.${nombre}.env]`,
      ...Object.entries(env).map(([k,v])=> k+' = '+JSON.stringify(v)), ''].join('\n'),
  };
  return {
    nombre:nombre+'.json',
    texto:JSON.stringify({mcpServers:{[nombre]:{command:'python',args,env}}},null,2),
  };
}
