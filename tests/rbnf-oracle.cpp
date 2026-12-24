#include <unicode/rbnf.h>
#include <unicode/unistr.h>
#include <unicode/locid.h>
#include <fstream>
#include <iostream>
#include <sstream>
int main(int argc,char**argv){
 if(argc<4)return 1;
 std::ifstream in(argv[1]);std::stringstream ss;ss<<in.rdbuf();
 UErrorCode status=U_ZERO_ERROR;UParseError error;
 icu::RuleBasedNumberFormat formatter(icu::UnicodeString::fromUTF8(ss.str()),icu::Locale::getEnglish(),error,status);
 if(U_FAILURE(status)){std::cerr<<u_errorName(status)<<" "<<error.line<<":"<<error.offset;return 2;}
 for(int i=3;i<argc;i++){
  icu::UnicodeString output;icu::FieldPosition pos(0);status=U_ZERO_ERROR;
  formatter.format((int64_t)std::stoll(argv[i]),icu::UnicodeString::fromUTF8(argv[2]),output,pos,status);
  if(U_FAILURE(status)){std::cerr<<u_errorName(status);return 3;}
  std::string utf8;output.toUTF8String(utf8);std::cout<<argv[i]<<"\t"<<utf8<<"\n";
 }
}
