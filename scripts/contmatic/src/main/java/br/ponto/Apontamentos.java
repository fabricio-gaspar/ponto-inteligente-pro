package br.ponto;

import com.google.gson.Gson;
import java.io.*;
import java.nio.file.*;
import java.time.YearMonth;
import java.util.*;
import org.apache.poi.hssf.usermodel.HSSFWorkbook;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.ss.util.CellReference;

/** Fills only reference cells in an original BIFF8 Contmatic monthly worksheet. */
public final class Apontamentos {
    record Entry(String employee, String event, int minutes) {}
    record Batch(int version, String document, String month, String snapshotHash, List<Entry> entries) {}
    private static final DataFormatter DISPLAY = new DataFormatter(Locale.forLanguageTag("pt-BR"));

    private static String text(Cell c) {
        return c == null ? "" : DISPLAY.formatCellValue(c).trim();
    }
    private static String anchor(Sheet sheet, String address) {
        CellReference cell = new CellReference(address);
        Row row = sheet.getRow(cell.getRow());
        return row == null ? "" : text(row.getCell(cell.getCol()));
    }
    private static void require(boolean ok, String message) {
        if (!ok) throw new IllegalArgumentException(message);
    }
    private static String digits(String id) { return id.replaceAll("[./ -]", "").toUpperCase(Locale.ROOT); }
    private static String employeeId(String id) { return id.replaceFirst("^0+(?!$)", ""); }

    public static void main(String[] args) throws IOException {
        require(args.length == 12, "Uso: lote.json modelo.xls pastaSaida aba linhaInicial linhaFinal colEmp colEvento colRef celDocumento celCompetencia HHMM|CENTESIMAL");
        Batch batch;
        try (Reader reader = Files.newBufferedReader(Path.of(args[0]))) { batch = new Gson().fromJson(reader, Batch.class); }
        require(batch.version() == 1 && batch.snapshotHash().matches("[0-9a-f]{64}"), "Lote ou fechamento inválido.");
        YearMonth month = YearMonth.parse(batch.month());
        Path template = Path.of(args[1]);
        require(template.getFileName().toString().toLowerCase(Locale.ROOT).endsWith(".xls"), "Selecione o arquivo .xls do Contmatic.");
        Path output = Path.of(args[2]).resolve(template.getFileName());
        require(!Files.exists(output), "O destino já existe. Use uma pasta vazia.");
        boolean centesimal = args[11].equals("CENTESIMAL");
        require(centesimal || args[11].equals("HHMM"), "Informe a unidade de referência do evento no Phoenix.");
        var pending = new LinkedHashMap<String,Integer>();
        for (Entry e : batch.entries()) {
            require(e.employee().matches("[0-9]+") && e.event().matches("[0-9]{4}") && e.minutes() >= 0, "Evento inválido.");
            require(pending.putIfAbsent(employeeId(e.employee())+"/"+e.event(), e.minutes())==null, "Evento repetido no lote.");
        }
        try (InputStream in = Files.newInputStream(template); HSSFWorkbook book = new HSSFWorkbook(in, true)) {
            Sheet sheet = book.getSheet(args[3]);
            require(sheet != null, "Aba não encontrada.");
            require(digits(anchor(sheet,args[9])).equals(digits(batch.document())), "Documento da empresa diverge do fechamento.");
            String period = anchor(sheet,args[10]);
            require(period.equals(batch.month()) || period.equals("%02d/%04d".formatted(month.getMonthValue(),month.getYear())), "Competência da planilha diverge do fechamento.");
            int first=Integer.parseInt(args[4])-1, last=Integer.parseInt(args[5])-1;
            require(first>=0 && first<=last && last<=sheet.getLastRowNum(), "Intervalo de linhas inválido.");
            int emp=CellReference.convertColStringToIndex(args[6]), event=CellReference.convertColStringToIndex(args[7]), ref=CellReference.convertColStringToIndex(args[8]);
            require(emp!=event && ref!=emp && ref!=event, "As três colunas devem ser diferentes.");
            String employee="";
            for (int i=first;i<=last;i++) {
                Row row=sheet.getRow(i);
                if(row==null) {employee="";continue;}
                String code=text(row.getCell(emp)), ev=text(row.getCell(event));
                if(!code.isEmpty()) employee=employeeId(code);
                if(ev.isEmpty()) { if(code.isEmpty()) employee=""; continue; }
                require(employee.matches("[0-9]+") && ev.matches("[0-9]{1,4}"), "Empregado ou evento inválido na linha "+(i+1));
                String key=employee+"/"+String.format(Locale.ROOT,"%04d",Integer.parseInt(ev));
                Integer mins=pending.remove(key);
                require(mins!=null,"Evento fora do lote ou repetido na linha "+(i+1));
                Cell cell=row.getCell(ref,Row.MissingCellPolicy.CREATE_NULL_AS_BLANK);
                require(cell.getCellType()==CellType.BLANK || (cell.getCellType()==CellType.STRING && text(cell).isEmpty()),"Referência já preenchida na linha "+(i+1));
                long units=centesimal?Math.round(mins*100.0/60):((long)mins/60)*100+mins%60;
                cell.setCellValue(String.format(Locale.ROOT,"%d,%02d",units/100,units%100));
            }
            require(pending.values().stream().noneMatch(v -> v!=0), "A planilha não contém todos os lançamentos com saldo.");
            Path temp=Files.createTempFile(output.getParent(),"apontamentos-",".tmp");
            try {
                try(OutputStream out=Files.newOutputStream(temp)){book.write(out);}
                Files.move(temp,output);
            } finally { Files.deleteIfExists(temp); }
        }
    }
}
