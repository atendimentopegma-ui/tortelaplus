program TortelaFiscalLocal;

{$APPTYPE CONSOLE}

uses
  System.SysUtils, System.Classes, System.JSON, System.IniFiles, System.RegularExpressions, System.IOUtils,
  ACBrNFe, ACBrDFe.Conversao, ACBrNFe.Classes, pcnConversao, pcnConversaoNFe, ACBrDFeSSL, ACBrUtil.XMLHTML;

var
  NFe: TACBrNFe;
  Line, Method, Response, RequestId, ConfigPath: string;
  Request, Answer: TJSONObject;
  Args: TJSONArray;
  Ini: TMemIniFile;
  Initialized, Done: Boolean;
  RawMode: Boolean;
  RawInputXML, RawSignedXML: string;

function Arg(Index: Integer): string;
begin
  Result := '';
  if (Args <> nil) and (Index < Args.Count) then Result := Args.Items[Index].Value;
end;

function ProductionEnabled: Boolean;
begin
  Result := False;
{$IFDEF STORE_READY}
  Result := GetEnvironmentVariable('TORTELAPLUS_FISCAL_ALLOW_PRODUCTION') = '1';
{$ENDIF}
end;

procedure RequireHomologation;
begin
  if not Initialized then raise Exception.Create('Inicialize o motor local primeiro.');
  if (NFe.Configuracoes.WebServices.Ambiente <> taHomologacao) and not ProductionEnabled then
    raise Exception.Create('Este motor permite somente homologacao.');
end;

function EscapeXML(const Value: string): string;
begin
  Result := StringReplace(Value, '&', '&amp;', [rfReplaceAll]);
  Result := StringReplace(Result, '<', '&lt;', [rfReplaceAll]);
  Result := StringReplace(Result, '>', '&gt;', [rfReplaceAll]);
end;

procedure SignPreservingNewFields;
var Prepared, Supplement: string;
    UTF8Raw: AnsiString;
    ProductName: TRegEx;
begin
  RequireHomologation;
  if RawSignedXML <> '' then Exit;
  if NFe.NotasFiscais.Count <> 1 then raise Exception.Create('Fluxo RTC preservado exige uma nota por lote.');
  if Pos('<Signature', RawInputXML) > 0 then raise Exception.Create('Entrada RTC deve ser XML ainda nao assinado.');
  NFe.SSL.CarregarCertificado;
  NFe.SSL.ValidarCNPJCertificado(NFe.NotasFiscais.Items[0].NFe.Emit.CNPJCPF);
  Prepared := TRegEx.Replace(RawInputXML, '<infNFeSupl\b[^>]*>[\s\S]*?</infNFeSupl>', '');
  if (NFe.NotasFiscais.Items[0].NFe.Ide.modelo = 65) and (NFe.Configuracoes.WebServices.Ambiente = taHomologacao) then
  begin
    ProductName := TRegEx.Create('<xProd>[\s\S]*?</xProd>');
    Prepared := ProductName.Replace(Prepared, '<xProd>NOTA FISCAL EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL</xProd>', 1);
  end;
  UTF8Raw := ConverteXMLtoUTF8(Prepared);
  Prepared := NFe.SSL.Assinar(string(UTF8Raw), 'NFe', 'infNFe');
  if NFe.NotasFiscais.Items[0].NFe.Ide.modelo = 65 then
  begin
    Supplement := '<infNFeSupl><qrCode>' + EscapeXML(NFe.GetURLQRCode(NFe.NotasFiscais.Items[0].NFe)) +
      '</qrCode><urlChave>' + EscapeXML(NFe.GetURLConsultaNFCe(NFe.NotasFiscais.Items[0].NFe.Ide.cUF, NFe.Configuracoes.WebServices.Ambiente, 4)) + '</urlChave></infNFeSupl>';
    Prepared := StringReplace(Prepared, '</infNFe>', '</infNFe>' + Supplement, []);
  end;
  NFe.NotasFiscais.Items[0].XML := Prepared;
  if not NFe.NotasFiscais.Items[0].VerificarAssinatura then raise Exception.Create('Assinatura RTC nao passou na verificacao criptografica.');
  RawSignedXML := Prepared;
end;

procedure Configure;
begin
  Ini := TMemIniFile.Create(ConfigPath, TEncoding.UTF8);
  try
    if (Ini.ReadInteger('NFe', 'Ambiente', -1) <> 1) and not ProductionEnabled then
      raise Exception.Create('Configuracao recusada: somente homologacao.');
    NFe.Configuracoes.WebServices.Ambiente := taHomologacao;
    if ProductionEnabled and (Ini.ReadInteger('NFe', 'Ambiente', -1) = 0) then NFe.Configuracoes.WebServices.Ambiente := taProducao;
    NFe.Configuracoes.WebServices.UF := Ini.ReadString('DFe', 'UF', 'SP');
    NFe.Configuracoes.WebServices.Visualizar := False;
    NFe.Configuracoes.Geral.ModeloDF := moNFCe;
    NFe.Configuracoes.Geral.VersaoDF := ve400;
    NFe.Configuracoes.Geral.VersaoQRCode := veqr300;
    NFe.Configuracoes.Geral.SSLLib := libOpenSSL;
    NFe.Configuracoes.Geral.SSLXmlSignLib := xsLibXml2;
    NFe.Configuracoes.Geral.Salvar := True;
    NFe.Configuracoes.Geral.IdCSC := Ini.ReadString('NFe', 'IdCSC', '');
    NFe.Configuracoes.Geral.CSC := Ini.ReadString('NFe', 'CSC', '');
    NFe.Configuracoes.Certificados.ArquivoPFX := Ini.ReadString('DFe', 'ArquivoPFX', '');
    NFe.Configuracoes.Certificados.Senha := Ini.ReadString('DFe', 'Senha', '');
    NFe.Configuracoes.Arquivos.PathSchemas := Ini.ReadString('NFe', 'PathSchemas', '');
    NFe.Configuracoes.Arquivos.PathSalvar := Ini.ReadString('NFe', 'PathSalvar', '');
    Initialized := True;
  finally
    Ini.Free;
  end;
end;

function Execute: string;
var I: Integer;
begin
  Result := '';
  if Method = 'inicializar' then
  begin
    ConfigPath := Arg(0);
    Configure;
    if NFe.Configuracoes.WebServices.Ambiente = taHomologacao then
      Exit('TACBrNFe inicializado em homologacao.')
    else Exit('TACBrNFe inicializado em producao explicitamente habilitada.');
  end;
  if Method = 'identificar' then
  begin
{$IFDEF STORE_READY}
    Exit('TortelaFiscalStore;TACBrNFe;production-explicit-opt-in');
{$ELSE}
    Exit('TortelaFiscalLocal;TACBrNFe;homologacao-only');
{$ENDIF}
  end;
  RequireHomologation;
  if Method = 'configgravarvalor' then
  begin
    if (Arg(0) <> 'DFe') or (Arg(1) <> 'Senha') then
      raise Exception.Create('Alteracao de configuracao nao permitida.');
    NFe.Configuracoes.Certificados.Senha := Arg(2);
  end
  else if Method = 'limparlista' then
  begin
    NFe.NotasFiscais.Clear;
    RawMode := False;
    RawInputXML := '';
    RawSignedXML := '';
  end
  else if Method = 'limparlistaeventos' then NFe.EventoNFe.Evento.Clear
  else if Method = 'carregarxml' then
  begin
    RawInputXML := TFile.ReadAllText(Arg(0), TEncoding.UTF8);
    if (Pos('<!DOCTYPE', UpperCase(RawInputXML)) > 0) or (Pos('<!ENTITY', UpperCase(RawInputXML)) > 0) then
      raise Exception.Create('DTD e entidades externas nao sao permitidas.');
    RawMode := (Pos('<cAtivSN>', RawInputXML)>0) or (Pos('<tpRegimeIBSCBS>', RawInputXML)>0) or
      (Pos('<gTribSN>', RawInputXML)>0) or (Pos('<vUnComLiq>', RawInputXML)>0) or
      (Pos('<gPgtoVinc>', RawInputXML)>0) or (Pos('<DFeReferenciado>', RawInputXML)>0);
    RawSignedXML := '';
    if not NFe.NotasFiscais.LoadFromFile(Arg(0)) then
      raise Exception.Create('Nao foi possivel carregar XML.');
    for I := 0 to NFe.NotasFiscais.Count - 1 do
      if NFe.NotasFiscais.Items[I].NFe.Ide.tpAmb <> NFe.Configuracoes.WebServices.Ambiente then
      begin
        NFe.NotasFiscais.Clear;
        raise Exception.Create('XML de producao recusado pelo motor local.');
      end;
    if NFe.NotasFiscais.Count > 0 then
      if NFe.NotasFiscais.Items[0].NFe.Ide.modelo = 55 then NFe.Configuracoes.Geral.ModeloDF := moNFe
      else NFe.Configuracoes.Geral.ModeloDF := moNFCe;
  end
  else if Method = 'certificado' then
  begin
    NFe.SSL.CarregarCertificado;
    Result := 'Certificado A1 carregado pelo TACBrNFe.';
  end
  else if Method = 'obterxml' then
  begin
    if NFe.NotasFiscais.Count = 0 then raise Exception.Create('Nenhuma nota carregada.');
    Result := NFe.NotasFiscais.Items[0].XMLAssinado;
  end
  else if Method = 'assinar' then
  begin
    if RawMode then SignPreservingNewFields else NFe.NotasFiscais.Assinar;
  end
  else if Method = 'validar' then NFe.NotasFiscais.Validar
  else if Method = 'statusservico' then
  begin
    NFe.WebServices.StatusServico.Executar;
    Result := 'cStat=' + IntToStr(NFe.WebServices.StatusServico.cStat) + #10 +
      'xMotivo=' + NFe.WebServices.StatusServico.xMotivo;
  end
  else if Method = 'enviar' then
  begin
    if NFe.NotasFiscais.Count = 0 then raise Exception.Create('Nenhuma nota carregada.');
    if NFe.Configuracoes.Geral.CSC = '' then raise Exception.Create('CSC de homologacao ausente.');
    if RawMode then
    begin
      SignPreservingNewFields;
      NFe.NotasFiscais.Validar;
      NFe.WebServices.Envia(StrToIntDef(Arg(0), 1), True, False);
    end
    else NFe.Enviar(StrToIntDef(Arg(0), 1), False, True, False);
    Result := 'cStat=' + IntToStr(NFe.WebServices.Enviar.cStat) + #10 +
      'xMotivo=' + NFe.WebServices.Enviar.xMotivo + #10 +
      'nProt=' + NFe.WebServices.Enviar.Protocolo;
    if NFe.NotasFiscais.Count > 0 then Result := Result + #10 +
      'chNFe=' + Copy(NFe.NotasFiscais.Items[0].NFe.infNFe.ID, 4, 44);
  end
  else if Method = 'consultar' then
  begin
    NFe.Consultar(Arg(0));
    Result := 'cStat=' + IntToStr(NFe.WebServices.Consulta.cStat) + #10 +
      'xMotivo=' + NFe.WebServices.Consulta.xMotivo + #10 +
      'nProt=' + NFe.WebServices.Consulta.Protocolo;
  end
  else raise Exception.Create('Metodo nao implementado no motor local: ' + Method);
end;

begin
  SetTextCodePage(Input, CP_UTF8);
  SetTextCodePage(Output, CP_UTF8);
  NFe := TACBrNFe.Create(nil);
  Initialized := False;
  Done := False;
  try
    while not Eof(Input) and not Done do
    begin
      ReadLn(Line);
      Request := nil;
      Answer := TJSONObject.Create;
      RequestId := '';
      try
        try
          Request := TJSONObject.ParseJSONValue(Line) as TJSONObject;
          if Request = nil then raise Exception.Create('JSON invalido.');
          RequestId := Request.GetValue<string>('id', '');
          Method := LowerCase(Request.GetValue<string>('method', ''));
          Args := Request.GetValue<TJSONArray>('args');
          Done := Method = 'shutdown';
          if Done then Response := '' else Response := Execute;
          Answer.AddPair('ok', TJSONBool.Create(True));
          Answer.AddPair('code', TJSONNumber.Create(0));
          Answer.AddPair('response', Response);
        except
          on E: Exception do
          begin
            Answer.AddPair('ok', TJSONBool.Create(False));
            Answer.AddPair('code', TJSONNumber.Create(-999));
            Answer.AddPair('error', E.Message);
          end;
        end;
        Answer.AddPair('id', RequestId);
        WriteLn(Answer.ToJSON);
        Flush(Output);
      finally
        Request.Free;
        Answer.Free;
      end;
    end;
  finally
    NFe.Free;
  end;
end.
