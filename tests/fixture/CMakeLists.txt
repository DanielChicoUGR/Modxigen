cmake_minimum_required(VERSION 3.20)
project(tempo VERSION 1.2.0 LANGUAGES CXX)

add_library(tempo src/scheduler.cpp src/trace.cpp)
target_include_directories(tempo PUBLIC include)
target_compile_features(tempo PUBLIC cxx_std_20)

add_executable(blink examples/blink.cpp)
target_link_libraries(blink PRIVATE tempo)
