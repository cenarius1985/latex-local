export interface EdicionAcento {
  from: number;
  to: number;
  text: string;
}

export interface PlanAcentos {
  ruta: string;
  plan: {
    before: string;
    after: string;
    edits: EdicionAcento[];
  };
}
