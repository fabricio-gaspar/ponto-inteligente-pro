package br.ponto;

import org.apache.poi.hssf.usermodel.HSSFWorkbook;
import org.apache.poi.ss.usermodel.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;
import java.nio.file.*;
import static org.junit.jupiter.api.Assertions.*;

class ApontamentosTest {
    @TempDir Path dir;
    Path input,output;
    String[] args;
    @BeforeEach void setup() throws Exception {
        input=dir.resolve("teste.xls");
        output=Files.createDirectory(dir.resolve("resultado"));
        try(var book=new HSSFWorkbook()) {
            var sheet=book.createSheet("Mensal");
            var meta=sheet.createRow(0);
            meta.createCell(0).setCellValue("00.000.000/0001-01");
            meta.createCell(1).setCellValue("11/2026");
            var row=sheet.createRow(2);
            row.createCell(0).setCellValue("007");
            row.createCell(1).setCellValue("0012");
            sheet.createRow(3).createCell(1).setCellValue("0021");
            book.createSheet("Controle").createRow(0).createCell(0).setCellValue("preservado");
            book.setSheetHidden(1,true);
            try(var stream=Files.newOutputStream(input)){book.write(stream);}
        }
        var batch=dir.resolve("lote.json");
        Files.writeString(batch,"""
          {"version":1,"month":"2026-11","document":"00000000000101","snapshotHash":"%s","entries":[
           {"employee":"7","event":"0012","minutes":90},{"employee":"7","event":"0021","minutes":15}]}
          """.formatted("a".repeat(64)));
        args=new String[]{batch.toString(),input.toString(),output.toString(),"Mensal","3","4","A","B","C","A1","B1","HHMM"};
    }
    @Test void roundTrip() throws Exception {
        var original=Files.readAllBytes(input);
        Apontamentos.main(args);
        try(var in=Files.newInputStream(output.resolve("teste.xls"));var book=new HSSFWorkbook(in)){
            var sheet=book.getSheet("Mensal");
            assertEquals("1,30",sheet.getRow(2).getCell(2).getStringCellValue());
            assertEquals("0,15",sheet.getRow(3).getCell(2).getStringCellValue());
            assertEquals("007",sheet.getRow(2).getCell(0).getStringCellValue());
            assertTrue(book.isSheetHidden(1));
        }
        assertArrayEquals(original,Files.readAllBytes(input));
        assertThrows(IllegalArgumentException.class,()->Apontamentos.main(args));
    }
    @Test void centesimal() throws Exception {
        args[11]="CENTESIMAL";
        Apontamentos.main(args);
        try(var in=Files.newInputStream(output.resolve("teste.xls"));var book=new HSSFWorkbook(in)){
            assertEquals("1,50",book.getSheetAt(0).getRow(2).getCell(2).getStringCellValue());
        }
    }
    @Test void refusesPartialMapping() {
        args[5]="3";
        assertThrows(IllegalArgumentException.class,()->Apontamentos.main(args));
        assertFalse(Files.exists(output.resolve("teste.xls")));
    }
    @Test void refusesWrongEmployer() {
        args[9]="B1";
        assertThrows(IllegalArgumentException.class,()->Apontamentos.main(args));
        assertFalse(Files.exists(output.resolve("teste.xls")));
    }
}
